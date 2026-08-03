import { redirect } from "next/navigation";
import { FriendsClient } from "@/components/FriendsClient";
import { auth } from "@/lib/auth";
import { getFriendshipsForUser, getGroupsForUser, getProfile } from "@/lib/data";

export default async function FriendsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const profile = await getProfile(session.user.id);
  if (!profile) redirect("/login");

  const rows = await getFriendshipsForUser(session.user.id);
  const mapRow = (f: (typeof rows)[number]) => ({
    friendship: f.friendship,
    profile: f.friendship.requester_id === session.user.id ? f.addressee : f.requester,
  });

  const initialFriends = rows.filter((f) => f.friendship.status === "accepted").map(mapRow);
  const initialPending = rows
    .filter((f) => f.friendship.status === "pending" && f.friendship.addressee_id === session.user.id)
    .map(mapRow);

  const initialGroups = await getGroupsForUser(session.user.id);

  return (
    <FriendsClient
      userId={session.user.id}
      myInviteCode={profile.invite_code}
      initialFriends={initialFriends}
      initialPending={initialPending}
      initialGroups={initialGroups}
    />
  );
}
