"use server";

/**
 * BETA: ocr-misread-report
 * Let the developer remove an OCR misread report from the inbox.
 * Remove with `src/beta/` (see src/beta/README.md).
 */

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { DEVELOPER_EMAIL } from "@/lib/developer";

export async function deleteOcrReportAction(id: string) {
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
    return { ok: false as const, error: "Invalid report" };
  }

  await db.execute(sql`
    delete from beta_feedback
    where id = ${id}::uuid and kind = ${"ocr_misread"}
  `);
  revalidatePath("/dev/feedback");
  revalidatePath("/beta/ocr-reports");
  return { ok: true as const };
}
