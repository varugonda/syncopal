"use server";

/**
 * BETA: ocr-misread-report
 * Notify the developer that a schedule screenshot was misread.
 * Remove with `src/beta/` (see src/beta/README.md).
 */

import { eq, sql } from "drizzle-orm";
import webpush from "web-push";
import { auth } from "@/lib/auth";
import { BETA_DEVELOPER_EMAIL } from "@/beta/config";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

const MAX_SCREENSHOT_BYTES = 6 * 1024 * 1024;

export async function reportOcrMisreadAction(formData: FormData) {
  const session = await auth();
  if (!session?.user?.id) {
    return { ok: false as const, error: "Sign in required" };
  }

  const year = Number(formData.get("year"));
  const month = Number(formData.get("month"));
  const keptCount = Number(formData.get("keptCount"));
  const skippedCount = Number(formData.get("skippedCount"));
  const screenshot = formData.get("screenshot");

  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    month < 0 ||
    month > 11
  ) {
    return { ok: false as const, error: "Invalid month" };
  }

  if (!(screenshot instanceof File) || screenshot.size === 0) {
    return { ok: false as const, error: "Screenshot is required" };
  }
  if (screenshot.size > MAX_SCREENSHOT_BYTES) {
    return { ok: false as const, error: "Screenshot is too large to send" };
  }
  const mime = screenshot.type || "image/jpeg";
  if (!mime.startsWith("image/")) {
    return { ok: false as const, error: "Screenshot must be an image" };
  }

  const [reporter] = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
    })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!reporter) {
    return { ok: false as const, error: "Account not found" };
  }

  const monthLabel = new Date(year, month, 1).toLocaleString("en", {
    month: "long",
    year: "numeric",
  });
  const reporterName =
    reporter.displayName.trim() || reporter.email.split("@")[0] || "Unknown user";

  const payload = {
    year,
    month,
    monthLabel,
    keptCount: Number.isFinite(keptCount) ? keptCount : 0,
    skippedCount: Number.isFinite(skippedCount) ? skippedCount : 0,
    reporterEmail: reporter.email,
    reporterName,
    fileName: screenshot.name,
  };

  const imageBytes = Buffer.from(await screenshot.arrayBuffer());

  let reportId: string | null = null;
  try {
    const inserted = await db.execute(sql`
      insert into beta_feedback (user_id, kind, payload, image_bytes, image_mime)
      values (
        ${reporter.id}::uuid,
        ${"ocr_misread"},
        ${JSON.stringify(payload)}::jsonb,
        ${imageBytes},
        ${mime}
      )
      returning id
    `);
    const rows = Array.isArray(inserted)
      ? inserted
      : ((inserted as { rows?: { id: string }[] }).rows ?? []);
    reportId = (rows[0] as { id?: string } | undefined)?.id ?? null;
  } catch {
    return {
      ok: false as const,
      error: "Could not save report. Try again in a moment.",
    };
  }

  const [developer] = await db
    .select({
      id: users.id,
      pushSubscription: users.pushSubscription,
    })
    .from(users)
    .where(eq(users.email, BETA_DEVELOPER_EMAIL))
    .limit(1);

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT ?? "mailto:hello@syncopals.app";
  const sub = developer?.pushSubscription as webpush.PushSubscription | null;
  const reportUrl = reportId
    ? `/beta/ocr-reports?id=${reportId}`
    : "/beta/ocr-reports";

  if (developer && sub && publicKey && privateKey) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      await webpush.sendNotification(
        sub,
        JSON.stringify({
          title: "OCR misread report",
          body: `${reporterName} · ${monthLabel} (screenshot attached)`,
          url: reportUrl,
        }),
      );
    } catch {
      // Report + screenshot are already saved — push is best-effort.
    }
  }

  return { ok: true as const };
}
