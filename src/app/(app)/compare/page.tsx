import { redirect } from "next/navigation";
import { CompareClient } from "@/components/CompareClient";
import { auth } from "@/lib/auth";
import {
  acceptedFriendOptions,
  getFriendshipsForUser,
  getGroupMemberIds,
  getProfile,
} from "@/lib/data";

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ u?: string; g?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const params = await searchParams;
  const [profile, rows, groupMemberIds] = await Promise.all([
    getProfile(session.user.id),
    getFriendshipsForUser(session.user.id),
    params.g ? getGroupMemberIds(params.g) : Promise.resolve([] as string[]),
  ]);
  if (!profile) redirect("/login");

  const friends = acceptedFriendOptions(rows, session.user.id);

  const initialSelectedIds = [session.user.id];
  if (params.u) initialSelectedIds.push(params.u);

  return (
    <CompareClient
      userId={session.user.id}
      myProfile={profile}
      friends={friends}
      initialSelectedIds={initialSelectedIds}
      groupMemberIds={groupMemberIds}
    />
  );
}
