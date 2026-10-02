import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { exchangeGoogleCode, finishGoogleConnect } from "@/lib/google-calendar";
import { verifyGoogleState } from "@/lib/google-oauth-state";

function finish(origin: string, google: string) {
  const url = new URL("/profile", origin);
  url.searchParams.set("google", google);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL("/login", origin));
  }

  const state = request.nextUrl.searchParams.get("state") ?? "";
  if (!verifyGoogleState(state, session.user.id)) {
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
