import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { googleAuthUrl, googleConfigured, STATE_COOKIE } from "@/lib/google-calendar";

export async function GET(request: Request) {
  const session = await auth();
  const origin = new URL(request.url).origin;
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL("/login", origin));
  }
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL("/profile?google=config", origin));
  }

  const state = randomBytes(32).toString("base64url");
  const response = NextResponse.redirect(googleAuthUrl(state));
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 10,
  });
  return response;
}
