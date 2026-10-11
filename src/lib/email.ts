import { Resend } from "resend";

const DEFAULT_FROM = "Syncopals <noreply@mail.syncopals.com>";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function sendPasswordResetEmail(input: {
  to: string;
  resetUrl: string;
  idempotencyKey: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return { ok: false as const, error: "RESEND_API_KEY is not set" };
  }

  const resend = new Resend(apiKey);
  const resetUrl = escapeHtml(input.resetUrl);
  const { error } = await resend.emails.send(
    {
      from: process.env.EMAIL_FROM?.trim() || DEFAULT_FROM,
      to: [input.to],
      subject: "Reset your Syncopals password",
      html: `<p>Choose a new password for your Syncopals account.</p>
<p><a href="${resetUrl}">Reset password</a></p>
<p>This link expires in one hour. If you did not ask for a reset, you can ignore this email.</p>`,
      text: `Choose a new password for your Syncopals account:\n\n${input.resetUrl}\n\nThis link expires in one hour. If you did not ask for a reset, you can ignore this email.`,
    },
    { idempotencyKey: input.idempotencyKey },
  );

  if (error) return { ok: false as const, error: error.message };
  return { ok: true as const };
}
