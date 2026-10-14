import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DeleteFeedbackButton } from "@/components/DeleteFeedbackButton";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { feedback, users } from "@/lib/db/schema";
import { DEVELOPER_EMAIL } from "@/lib/developer";

export default async function FeedbackInboxPage() {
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

  const rows = await db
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
    .limit(50);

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
            Feature requests and bug reports from the app.
          </p>
        </header>

        {rows.length === 0 ? (
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>Nothing yet.</p>
        ) : (
          <div style={{ display: "grid", gap: "0.75rem" }}>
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
          </div>
        )}
      </main>
    </div>
  );
}
