import { createHmac, timingSafeEqual } from "crypto";

const TEN_MINUTES_MS = 10 * 60 * 1000;

function authSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return secret;
}

/** Signed value Google will return unchanged. No browser cookie required. */
export function signGoogleState(userId: string) {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + TEN_MINUTES_MS }),
  ).toString("base64url");
  const sig = createHmac("sha256", authSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyGoogleState(state: string, userId: string) {
  const dot = state.lastIndexOf(".");
  if (dot <= 0) return false;
  const payload = state.slice(0, dot);
  const sig = state.slice(dot + 1);
  const expected = createHmac("sha256", authSecret()).update(payload).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return false;
  try {
    const json = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: unknown;
      exp?: unknown;
    };
    return json.uid === userId && typeof json.exp === "number" && json.exp > Date.now();
  } catch {
    return false;
  }
}
