import assert from "node:assert/strict";
import {
  RESET_EMAIL_COOLDOWN_MS,
  RESET_TOKEN_TTL_MS,
  createPasswordResetToken,
  hashPasswordResetToken,
  isResetEmailCoolingDown,
  passwordResetExpiresAt,
} from "./password-reset";

const token = createPasswordResetToken();
assert.ok(token.length >= 32);
assert.notEqual(hashPasswordResetToken(token), token);
assert.equal(hashPasswordResetToken(token), hashPasswordResetToken(token));
assert.notEqual(hashPasswordResetToken(token), hashPasswordResetToken(`${token}x`));

const now = new Date("2026-10-11T19:00:00Z");
assert.equal(passwordResetExpiresAt(now).getTime() - now.getTime(), RESET_TOKEN_TTL_MS);
assert.equal(isResetEmailCoolingDown(new Date(now.getTime() - 30_000), now), true);
assert.equal(
  isResetEmailCoolingDown(new Date(now.getTime() - RESET_EMAIL_COOLDOWN_MS), now),
  false,
);

console.log("password-reset: ok");
