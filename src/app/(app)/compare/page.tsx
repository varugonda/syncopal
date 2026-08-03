import { Suspense } from "react";
import { redirect } from "next/navigation";
import { CompareClient } from "@/components/CompareClient";
import { auth } from "@/lib/auth";
import { getFriendshipsForUser, getGroupMemberIds, getProfile } from "@/lib/data";

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ u?: string; g?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const profile = await getProfile(session.user.id);
  if (!profile) redirect("/login");

  const params = await searchParams;
  const rows = await getFriendshipsForUser(session.user.id);
  const friends = rows
    .filter((f) => f.friendship.status === "accepted")
    .map((f) => {
      const p =
        f.friendship.requester_id === session.user.id ? f.addressee : f.requester;
      return { id: p.id, display_name: p.display_name };
    });

  const initialSelectedIds = [session.user.id];
  if (params.u) initialSelectedIds.push(params.u);

  const groupMemberIds = params.g ? await getGroupMemberIds(params.g) : [];

  return (
    <Suspense fallback={<p style={{ color: "var(--ink-muted)" }}>Loading compare…</p>}>
      <CompareClient
        userId={session.user.id}
        myProfile={profile}
        friends={friends}
        initialSelectedIds={initialSelectedIds}
        groupMemberIds={groupMemberIds}
      />
    </Suspense>
  );
}
