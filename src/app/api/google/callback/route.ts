import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { exchangeGoogleCode, finishGoogleConnect, STATE_COOKIE } from "@/lib/google-calendar";

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function finish(origin: string, google: string) {
  const url = new URL("/profile", origin);
  url.searchParams.set("google", google);
  const response = NextResponse.redirect(url);
  response.cookies.set(STATE_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const session = await auth();
  if (!session?.user?.id) {
    const response = NextResponse.redirect(new URL("/login", origin));
    response.cookies.set(STATE_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
    return response;
  }

  const state = request.nextUrl.searchParams.get("state") ?? "";
  const cookie = request.cookies.get(STATE_COOKIE)?.value ?? "";
  if (!cookie || !state || !safeEqual(cookie, state)) {
    return finish(origin, "state");
  }

  if (request.nextUrl.searchParams.get("error")) {
    return finish(origin, "denied");
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) return finish(origin, "failed");

  const tokens = await exchangeGoogleCode(code);
  if ("error" in tokens) {
    const known = tokens.error === "invalid_client" || tokens.error === "redirect_uri_mismatch";
    return finish(origin, known ? tokens.error : "exchange");
  }
  if (!tokens.refreshToken) return finish(origin, "token");

  try {
    const connected = await finishGoogleConnect({
      userId: session.user.id,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      email: tokens.email,
    });
    const status = "error" in connected && connected.error ? connected.error : "connected";
    return finish(origin, status);
  } catch {
    return finish(origin, "calendar");
  }
}
