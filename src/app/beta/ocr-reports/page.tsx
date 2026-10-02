import { redirect } from "next/navigation";
import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { BETA_DEVELOPER_EMAIL } from "@/beta/config";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

/**
 * BETA: developer inbox for OCR misread reports (with screenshots).
 * Remove with `src/beta/` and this route folder.
 */

type ReportPayload = {
  monthLabel?: string;
  reporterName?: string;
  reporterEmail?: string;
  keptCount?: number;
  skippedCount?: number;
  fileName?: string;
};

type ReportRow = {
  id: string;
  created_at: string | Date;
  payload: ReportPayload;
  has_image: boolean;
};

export default async function BetaOcrReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const [viewer] = await db
    .select({ email: users.email, displayName: users.displayName })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if ((viewer?.email ?? "").toLowerCase() !== BETA_DEVELOPER_EMAIL) {
    redirect("/home");
  }

  const params = await searchParams;
  const result = await db.execute(sql`
    select
      id,
      created_at,
      payload,
      (image_bytes is not null) as has_image
    from beta_feedback
    where kind = ${"ocr_misread"}
    order by created_at desc
    limit 40
  `);

  const rows = (
    Array.isArray(result)
      ? result
      : ((result as { rows?: unknown[] }).rows ?? [])
  ) as ReportRow[];

  const focusId = params.id ?? rows[0]?.id;

  return (
    <div className="app-shell">
      <main className="app-main" style={{ display: "grid", gap: "1rem" }}>
        <header>
          <p
            style={{
              margin: 0,
              color: "var(--accent)",
              fontWeight: 700,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              fontSize: "0.72rem",
            }}
          >
            Beta
          </p>
          <h1 className="brand-mark" style={{ margin: "0.35rem 0 0", fontSize: "1.8rem" }}>
            OCR misread reports
          </h1>
          <p style={{ margin: "0.4rem 0 0", color: "var(--ink-muted)" }}>
            Screenshots + reporter names from beta testers.
          </p>
        </header>

        {rows.length === 0 ? (
          <p style={{ color: "var(--ink-muted)" }}>No reports yet.</p>
        ) : (
          <div style={{ display: "grid", gap: "0.75rem" }}>
            {rows.map((row) => {
              const payload =
                typeof row.payload === "string"
                  ? (JSON.parse(row.payload) as ReportPayload)
                  : row.payload;
              const active = row.id === focusId;
              const created =
                row.created_at instanceof Date
                  ? row.created_at.toLocaleString()
                  : new Date(row.created_at).toLocaleString();
              return (
                <article
                  key={row.id}
                  id={row.id}
                  className="panel"
                  style={{
                    padding: "1rem",
                    display: "grid",
                    gap: "0.75rem",
                    outline: active ? "1px solid var(--teal)" : undefined,
                  }}
                >
                  <div>
                    <strong style={{ fontSize: "1.05rem" }}>
                      {payload.reporterName || "Unknown user"}
                    </strong>
                    <p style={{ margin: "0.2rem 0 0", color: "var(--ink-muted)", fontSize: "0.85rem" }}>
                      {payload.reporterEmail} · {payload.monthLabel} · {created}
                    </p>
                    <p style={{ margin: "0.35rem 0 0", color: "var(--ink-muted)", fontSize: "0.85rem" }}>
                      Detected {payload.keptCount ?? 0} · empty/off{" "}
                      {payload.skippedCount ?? 0}
                      {payload.fileName ? ` · ${payload.fileName}` : ""}
                    </p>
                  </div>
                  {row.has_image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/beta/ocr-reports/image/${row.id}`}
                      alt={`Screenshot from ${payload.reporterName ?? "user"}`}
                      style={{
                        width: "100%",
                        borderRadius: 12,
                        border: "1px solid var(--line)",
                      }}
                    />
                  ) : (
                    <p style={{ margin: 0, color: "var(--ink-muted)" }}>
                      No screenshot attached.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}

        <Link href="/home" style={{ color: "var(--ink-muted)" }}>
          Back home
        </Link>
      </main>
    </div>
  );
}
