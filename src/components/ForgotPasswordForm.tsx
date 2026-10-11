"use client";

import Link from "next/link";
import { useState } from "react";
import { requestPasswordResetAction } from "@/lib/password-reset-actions";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await requestPasswordResetAction({ email });
      if ("error" in result && result.error) {
        setError(result.error);
        return;
      }
      setSent(true);
    } catch {
      setError("Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div style={{ display: "grid", gap: "0.85rem" }}>
        <p style={{ margin: 0 }}>
          If an account exists for that email, we sent a reset link. It expires in one hour.
        </p>
        <p style={{ margin: 0, textAlign: "center" }}>
          <Link href="/login" style={{ color: "var(--accent-soft)" }}>Back to sign in</Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: "0.85rem" }}>
      <p style={{ margin: 0, color: "var(--ink-muted)" }}>
        Enter the email on your account. If we find it, we&apos;ll send a link to choose a new password.
      </p>
      <div className="field">
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      {error && (
        <p style={{ color: "var(--danger)", margin: 0, fontSize: "0.9rem" }}>
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={loading}>
        {loading ? "Please wait…" : "Send reset link"}
      </button>
    </form>
  );
}
