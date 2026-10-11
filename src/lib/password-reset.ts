import { createHash, randomBytes } from "node:crypto";

/** Reset links stop working after one hour. */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/** Ignore repeat requests inside this window so one click cannot flood an inbox. */
export const RESET_EMAIL_COOLDOWN_MS = 60 * 1000;

export function createPasswordResetToken() {
  return randomBytes(32).toString("base64url");
}

export function hashPasswordResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function passwordResetExpiresAt(now = new Date()) {
  return new Date(now.getTime() + RESET_TOKEN_TTL_MS);
}

export function isResetEmailCoolingDown(createdAt: Date, now = new Date()) {
  return now.getTime() - createdAt.getTime() < RESET_EMAIL_COOLDOWN_MS;
}
