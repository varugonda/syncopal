"use server";

import { hash } from "bcryptjs";
import { and, desc, eq, gt } from "drizzle-orm";
import { AuthError } from "next-auth";
import { z } from "zod";
import { signIn } from "@/lib/auth";
import { db } from "@/lib/db";
import { passwordResetTokens, users } from "@/lib/db/schema";
import { sendPasswordResetEmail } from "@/lib/email";
import {
  createPasswordResetToken,
  hashPasswordResetToken,
  isResetEmailCoolingDown,
  passwordResetExpiresAt,
} from "@/lib/password-reset";

const emailSchema = z.string().email();

function appBaseUrl() {
  const configured = process.env.AUTH_URL?.replace(/\/$/, "");
  if (configured) return configured;
  return "http://localhost:3000";
}

export async function requestPasswordResetAction(input: { email: string }) {
  const email = input.email.toLowerCase().trim();
  if (!emailSchema.safeParse(email).success) {
    return { error: "Enter a valid email" };
  }

  const [user] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!user) return { ok: true as const };

  const [existing] = await db
    .select({ createdAt: passwordResetTokens.createdAt, expiresAt: passwordResetTokens.expiresAt })
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.userId, user.id))
    .orderBy(desc(passwordResetTokens.createdAt))
    .limit(1);

  if (
    existing &&
    existing.expiresAt.getTime() > Date.now() &&
    isResetEmailCoolingDown(existing.createdAt)
  ) {
    return { ok: true as const };
  }

  const token = createPasswordResetToken();
  const tokenHash = hashPasswordResetToken(token);

  await db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, user.id));
  await db.insert(passwordResetTokens).values({
    userId: user.id,
    tokenHash,
    expiresAt: passwordResetExpiresAt(),
  });

  const resetUrl = `${appBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  const sent = await sendPasswordResetEmail({
    to: user.email,
    resetUrl,
    idempotencyKey: `password-reset/${tokenHash}`,
  });

  if (!sent.ok) {
    await db.delete(passwordResetTokens).where(eq(passwordResetTokens.tokenHash, tokenHash));
    console.error("Password reset email failed:", sent.error);
    return { error: "Could not send the reset email. Try again." };
  }

  return { ok: true as const };
}

export async function resetPasswordAction(input: { token: string; password: string }) {
  const token = input.token.trim();
  if (!token) return { error: "This reset link is invalid." };
  if (input.password.length < 6) {
    return { error: "Password must be at least 6 characters" };
  }

  const passwordHash = await hash(input.password, 12);
  const tokenHash = hashPasswordResetToken(token);

  const user = await db.transaction(async (tx) => {
    const [claimed] = await tx
      .delete(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          gt(passwordResetTokens.expiresAt, new Date()),
        ),
      )
      .returning({ userId: passwordResetTokens.userId });

    if (!claimed) return null;

    const [updated] = await tx
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, claimed.userId))
      .returning({ email: users.email });

    await tx
      .delete(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, claimed.userId));

    return updated ?? null;
  });

  if (!user) return { error: "This reset link is invalid or has expired." };

  try {
    await signIn("credentials", {
      email: user.email,
      password: input.password,
      redirect: false,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return { error: "Password updated. Sign in with your new password." };
    }
    throw err;
  }

  return { ok: true as const };
}
