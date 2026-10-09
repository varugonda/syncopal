import Link from "next/link";
import { LoginForm } from "@/components/LoginForm";

export default function LoginPage() {
  return (
    <div className="app-shell">
      <main className="app-main" style={{ paddingTop: "calc(3rem + var(--safe-top))" }}>
        <p style={{ color: "var(--teal)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", fontSize: "0.72rem", marginBottom: "0.5rem" }}>
          Welcome back
        </p>
        <h1 className="brand-mark" style={{ fontSize: "2.4rem", margin: "0 0 1.5rem" }}>
          Syncopals
        </h1>
        <div className="panel" style={{ padding: "1.25rem" }}>
          <LoginForm mode="login" />
        </div>
        <p style={{ textAlign: "center", marginTop: "1.25rem", color: "var(--ink-muted)" }}>
          New here? <Link href="/signup" style={{ color: "var(--accent-soft)" }}>Create an account</Link>
        </p>
      </main>
    </div>
  );
}
