import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

export default async function LandingPage() {
  const session = await auth();
  if (session?.user) redirect("/home");

  return (
    <div className="app-shell">
      <main
        className="app-main"
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          minHeight: "var(--app-height, 100svh)",
          paddingBottom: "2rem",
        }}
      >
        <div style={{ flex: 1, display: "grid", placeItems: "center", paddingTop: "12vh" }}>
          <div style={{ textAlign: "center", maxWidth: 340 }}>
            <p
              style={{
                margin: "0 0 0.75rem",
                color: "var(--teal)",
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                fontSize: "0.75rem",
              }}
            >
              For nurses who sync life around shifts
            </p>
            <h1
              className="brand-mark"
              style={{
                fontSize: "clamp(2.8rem, 12vw, 3.6rem)",
                margin: 0,
                animation: "pulseSoft 4s ease-in-out infinite",
              }}
            >
              Syncopal
            </h1>
            <p
              style={{
                margin: "1rem 0 0",
                color: "var(--ink-muted)",
                fontSize: "1.05rem",
                lineHeight: 1.45,
              }}
            >
              Upload your schedule, invite your crew, and find when you&apos;re
              all free — on your phone.
            </p>
          </div>
        </div>

        <div style={{ display: "grid", gap: "0.75rem" }}>
          <Link href="/signup" className="btn btn-primary">
            Get started
          </Link>
          <Link href="/login" className="btn btn-secondary">
            I already have an account
          </Link>
        </div>
      </main>
    </div>
  );
}
