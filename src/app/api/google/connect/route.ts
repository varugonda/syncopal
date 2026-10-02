import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { googleAuthUrl, googleConfigured, STATE_COOKIE } from "@/lib/google-calendar";

function stateCookie(secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 10,
  };
}

export async function GET(request: NextRequest) {
  const session = await auth();
  const origin = request.nextUrl.origin;
  const secure = request.nextUrl.protocol === "https:";
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL("/login", origin));
  }
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL("/profile?google=config", origin));
  }

  // A cookie set on a redirect straight to Google is dropped by mobile Safari.
  // Park it with a same-site redirect first, then send the browser to Google.
  if (request.nextUrl.searchParams.get("ready") !== "1") {
    const state = randomBytes(32).toString("base64url");
    const next = new URL("/api/google/connect", origin);
    next.searchParams.set("ready", "1");
    const response = NextResponse.redirect(next);
    response.cookies.set(STATE_COOKIE, state, stateCookie(secure));
    return response;
  }

  const state = request.cookies.get(STATE_COOKIE)?.value;
  if (!state) {
    return NextResponse.redirect(new URL("/profile?google=state", origin));
  }
  return NextResponse.redirect(googleAuthUrl(state));
}
