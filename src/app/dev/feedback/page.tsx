import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DeleteFeedbackButton } from "@/components/DeleteFeedbackButton";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { feedback, users } from "@/lib/db/schema";
import { DEVELOPER_EMAIL } from "@/lib/developer";
// BETA: ocr-misread-report — remove with src/beta/
import { OcrReportCards } from "@/beta/ocr-misread-report/OcrReportCards";
import { loadOcrMisreadReports } from "@/beta/ocr-misread-report/ocr-reports";

export default async function FeedbackInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const [viewer] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if ((viewer?.email ?? "").toLowerCase() !== DEVELOPER_EMAIL) {
    redirect("/home");
  }

  const params = await searchParams;
  const [rows, ocrReports] = await Promise.all([
    db
      .select({
        id: feedback.id,
        kind: feedback.kind,
        message: feedback.message,
        path: feedback.path,
        createdAt: feedback.createdAt,
        displayName: users.displayName,
        email: users.email,
      })
      .from(feedback)
      .innerJoin(users, eq(users.id, feedback.userId))
      .orderBy(desc(feedback.createdAt))
      .limit(50),
    // BETA: ocr-misread-report — remove with src/beta/
    loadOcrMisreadReports(),
  ]);

  const empty = rows.length === 0 && ocrReports.length === 0;
  const focusId = params.id ?? ocrReports[0]?.id;

  return (
    <div className="app-shell">
      <main className="app-main" style={{ display: "grid", gap: "1rem" }}>
        <header>
          <Link href="/profile" style={{ color: "var(--accent-soft)", fontSize: "0.85rem" }}>
            Back to profile
          </Link>
          <p
            style={{
              margin: "0.65rem 0 0",
              color: "var(--teal)",
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              fontSize: "0.72rem",
            }}
          >
            Developer
          </p>
          <h1 className="brand-mark" style={{ margin: "0.25rem 0 0", fontSize: "1.8rem" }}>
            Feedback
          </h1>
          <p style={{ margin: "0.4rem 0 0", color: "var(--ink-muted)" }}>
            Feature requests, bug reports, and OCR misread reports from the app.
          </p>
        </header>

        {empty ? (
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>Nothing yet.</p>
        ) : (
          <>
            {/* BETA: ocr-misread-report — remove with src/beta/ */}
            {ocrReports.length > 0 && (
              <section style={{ display: "grid", gap: "0.75rem" }}>
                <h2
                  style={{
                    margin: 0,
                    fontSize: "0.95rem",
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                    color: "var(--ink-muted)",
                  }}
                >
                  OCR misread reports
                </h2>
                <OcrReportCards rows={ocrReports} focusId={focusId} />
              </section>
            )}

            {rows.length > 0 && (
              <section style={{ display: "grid", gap: "0.75rem" }}>
                {ocrReports.length > 0 && (
                  <h2
                    style={{
                      margin: 0,
                      fontSize: "0.95rem",
                      letterSpacing: "0.04em",
                      textTransform: "uppercase",
                      color: "var(--ink-muted)",
                    }}
                  >
                    Feature requests and bugs
                  </h2>
                )}
                {rows.map((row) => (
                  <article
                    key={row.id}
                    className="panel"
                    style={{ padding: "1rem", display: "grid", gap: "0.45rem" }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: "0.75rem",
                        alignItems: "baseline",
                      }}
                    >
                      <strong>{row.kind === "bug" ? "Bug report" : "Feature request"}</strong>
                      <span style={{ color: "var(--ink-muted)", fontSize: "0.8rem" }}>
                        {row.createdAt.toLocaleString()}
                      </span>
                    </div>
                    <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{row.message}</p>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "0.75rem",
                      }}
                    >
                      <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.85rem" }}>
                        {row.displayName.trim() || row.email} · {row.email}
                        {row.path ? ` · ${row.path}` : ""}
                      </p>
                      <DeleteFeedbackButton id={row.id} />
                    </div>
                  </article>
                ))}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
