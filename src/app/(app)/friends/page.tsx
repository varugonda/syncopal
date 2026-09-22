import { redirect } from "next/navigation";
import { FriendsClient } from "@/components/FriendsClient";
import { auth } from "@/lib/auth";
import { getFriendshipsForUser, getGroupsForUser, getProfile } from "@/lib/data";

/** Keep one friendship per other user (guards against bidirectional duplicates). */
function dedupeFriendRows<T extends { profile: { id: string } }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.profile.id)) return false;
    seen.add(row.profile.id);
    return true;
  });
}

export default async function FriendsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const [profile, rows, initialGroups] = await Promise.all([
    getProfile(session.user.id),
    getFriendshipsForUser(session.user.id),
    getGroupsForUser(session.user.id),
  ]);
  if (!profile) redirect("/login");

  const mapRow = (f: (typeof rows)[number]) => ({
    friendship: f.friendship,
    profile: f.friendship.requester_id === session.user.id ? f.addressee : f.requester,
  });

  const initialFriends = dedupeFriendRows(
    rows.filter((f) => f.friendship.status === "accepted").map(mapRow),
  );
  const initialPending = dedupeFriendRows(
    rows
      .filter((f) => f.friendship.status === "pending" && f.friendship.addressee_id === session.user.id)
      .map(mapRow),
  );

  return (
    <FriendsClient
      myInviteCode={profile.invite_code}
      initialFriends={initialFriends}
      initialPending={initialPending}
      initialGroups={initialGroups}
    />
  );
}
