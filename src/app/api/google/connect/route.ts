import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { googleAuthUrl, googleConfigured } from "@/lib/google-calendar";
import { signGoogleState } from "@/lib/google-oauth-state";

export async function GET(request: NextRequest) {
  const session = await auth();
  const origin = request.nextUrl.origin;
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL("/login", origin));
  }
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL("/profile?google=config", origin));
  }

  return NextResponse.redirect(googleAuthUrl(signGoogleState(session.user.id)));
}
