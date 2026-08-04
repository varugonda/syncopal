import { redirect } from "next/navigation";
import { ProfileClient } from "@/components/ProfileClient";
import { auth } from "@/lib/auth";
import {
  getColorPrefs,
  getFriendshipsForUser,
  getProfile,
  getScheduleShares,
  getShiftTypes,
} from "@/lib/data";
import { canViewOcrDebug } from "@/lib/ocr-debug";

export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const profile = await getProfile(session.user.id);
  if (!profile) redirect("/login");

  const shiftTypes = await getShiftTypes(session.user.id);
  const rows = await getFriendshipsForUser(session.user.id);
  const friends = rows
    .filter((f) => f.friendship.status === "accepted")
    .map((f) => {
      const p =
        f.friendship.requester_id === session.user.id ? f.addressee : f.requester;
      return { id: p.id, display_name: p.display_name };
    });

  const shares = await getScheduleShares(session.user.id);
  const colorPrefs = await getColorPrefs(session.user.id);

  return (
    <ProfileClient
      profile={profile}
      shiftTypes={shiftTypes}
      friends={friends}
      shares={shares}
      colorPrefs={colorPrefs}
      showOcrDebug={canViewOcrDebug(profile.email, profile.display_name)}
    />
  );
}
