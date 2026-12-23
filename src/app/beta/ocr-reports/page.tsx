import { redirect } from "next/navigation";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { BETA_DEVELOPER_EMAIL } from "@/beta/config";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { OcrReportCards } from "@/beta/ocr-misread-report/OcrReportCards";
import { loadOcrMisreadReports } from "@/beta/ocr-misread-report/ocr-reports";

/**
 * BETA: developer inbox for OCR misread reports (with screenshots).
 * Remove with `src/beta/` and this route folder.
 */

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
  const rows = await loadOcrMisreadReports();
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
            Screenshots + reporter names from beta testers. These also appear in the{" "}
            <Link href="/dev/feedback" style={{ color: "var(--accent-soft)" }}>
              feedback inbox
            </Link>
            .
          </p>
        </header>

        {rows.length === 0 ? (
          <p style={{ color: "var(--ink-muted)" }}>No reports yet.</p>
        ) : (
          <OcrReportCards rows={rows} focusId={focusId} />
        )}

        <Link href="/home" style={{ color: "var(--ink-muted)" }}>
          Back home
        </Link>
      </main>
    </div>
  );
}
