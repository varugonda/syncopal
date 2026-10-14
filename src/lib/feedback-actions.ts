"use server";

import { and, eq, gte, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import webpush from "web-push";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { feedback, users } from "@/lib/db/schema";
import { DEVELOPER_EMAIL } from "@/lib/developer";
import { sendFeedbackEmail } from "@/lib/email";

const MIN_MESSAGE = 8;
const MAX_MESSAGE = 2000;

function inboxUrl() {
  const base = (
    process.env.AUTH_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "") ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
  return `${base}/dev/feedback`;
}

export async function submitFeedbackAction(input: {
  kind: "feature" | "bug";
  message: string;
  path?: string;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    return { ok: false as const, error: "Sign in required" };
  }

  const kind = input.kind === "bug" || input.kind === "feature" ? input.kind : null;
  if (!kind) {
    return { ok: false as const, error: "Choose a feature request or a bug" };
  }

  const message = input.message.trim();
  if (message.length < MIN_MESSAGE) {
    return { ok: false as const, error: "Add a few more words so it's clear." };
  }
  if (message.length > MAX_MESSAGE) {
    return { ok: false as const, error: "Keep it under 2000 characters." };
  }

  const path =
    typeof input.path === "string" && input.path.startsWith("/")
      ? input.path.slice(0, 200)
      : "/home";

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

  const [recent] = await db
    .select({ id: feedback.id })
    .from(feedback)
    .where(
      and(
        eq(feedback.userId, reporter.id),
        gte(feedback.createdAt, new Date(Date.now() - 20_000)),
      ),
    )
    .limit(1);

  if (recent) {
    return { ok: false as const, error: "Give it a moment, then send again." };
  }

  try {
    await db.insert(feedback).values({
      userId: reporter.id,
      kind,
      message,
      path,
    });
  } catch {
    return {
      ok: false as const,
      error: "Could not send that. Try again in a moment.",
    };
  }

  const reporterName =
    reporter.displayName.trim() || reporter.email.split("@")[0] || "Someone";
  const kindLabel = kind === "bug" ? "Bug report" : "Feature request";

  try {
    await sendFeedbackEmail({
      to: DEVELOPER_EMAIL,
      kindLabel,
      message,
      reporterName,
      reporterEmail: reporter.email,
      inboxUrl: inboxUrl(),
    });
  } catch {
    // The note is already saved.
  }

  await notifyDeveloper({
    title: kindLabel,
    body: `${reporterName}: ${message.slice(0, 140)}`,
    url: "/dev/feedback",
  });

  return { ok: true as const };
}

export async function deleteFeedbackAction(id: string) {
  const session = await auth();
  if (!session?.user?.id) {
    return { ok: false as const, error: "Sign in required" };
  }

  const [viewer] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if ((viewer?.email ?? "").toLowerCase() !== DEVELOPER_EMAIL) {
    return { ok: false as const, error: "Not allowed" };
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return { ok: false as const, error: "Invalid note" };
  }

  await db.delete(feedback).where(eq(feedback.id, id));
  revalidatePath("/dev/feedback");
  return { ok: true as const };
}

async function notifyDeveloper(payload: { title: string; body: string; url: string }) {
  try {
    const [developer] = await db
      .select({ pushSubscription: users.pushSubscription })
      .from(users)
      .where(sql`lower(${users.email}) = ${DEVELOPER_EMAIL}`)
      .limit(1);

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT ?? "mailto:hello@syncopals.app";
    const sub = developer?.pushSubscription as webpush.PushSubscription | null;
    if (!sub || !publicKey || !privateKey) return;

    webpush.setVapidDetails(subject, publicKey, privateKey);
    await webpush.sendNotification(sub, JSON.stringify(payload));
  } catch {
    // Push is best-effort.
  }
}
