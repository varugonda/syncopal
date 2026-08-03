import { NextResponse } from "next/server";
import webpush from "web-push";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    userId: string;
    title: string;
    body?: string;
    url?: string;
  };

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT ?? "mailto:hello@shifthappens.app";

  if (!publicKey || !privateKey) {
    return NextResponse.json({ error: "VAPID keys not configured" }, { status: 500 });
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);

  const [profile] = await db
    .select({ pushSubscription: users.pushSubscription })
    .from(users)
    .where(eq(users.id, body.userId))
    .limit(1);

  const sub = profile?.pushSubscription as webpush.PushSubscription | null;
  if (!sub) {
    return NextResponse.json({ error: "No subscription" }, { status: 404 });
  }

  await webpush.sendNotification(
    sub,
    JSON.stringify({
      title: body.title,
      body: body.body ?? "",
      url: body.url ?? "/home",
    }),
  );

  return NextResponse.json({ ok: true });
}
