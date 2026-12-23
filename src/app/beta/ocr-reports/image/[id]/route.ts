import { eq, sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { BETA_DEVELOPER_EMAIL } from "@/beta/config";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { DEVELOPER_EMAIL } from "@/lib/developer";

/**
 * BETA: serve a stored OCR misread screenshot to the developer only.
 * Remove with `src/beta/`.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }

  const [viewer] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  const email = (viewer?.email ?? "").toLowerCase();
  if (email !== BETA_DEVELOPER_EMAIL && email !== DEVELOPER_EMAIL) {
    return new Response("Forbidden", { status: 403 });
  }

  const { id } = await context.params;
  const result = await db.execute(sql`
    select image_bytes, image_mime
    from beta_feedback
    where id = ${id}::uuid and kind = ${"ocr_misread"}
    limit 1
  `);

  const rows = Array.isArray(result)
    ? result
    : ((result as { rows?: unknown[] }).rows ?? []);
  const row = rows[0] as
    | { image_bytes?: Buffer | Uint8Array | null; image_mime?: string | null }
    | undefined;

  if (!row?.image_bytes) {
    return new Response("Not found", { status: 404 });
  }

  const bytes =
    row.image_bytes instanceof Buffer
      ? row.image_bytes
      : Buffer.from(row.image_bytes);

  return new Response(bytes, {
    headers: {
      "Content-Type": row.image_mime || "image/jpeg",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
