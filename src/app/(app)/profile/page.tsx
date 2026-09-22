import { redirect } from "next/navigation";
import { ProfileClient } from "@/components/ProfileClient";
import { auth } from "@/lib/auth";
import {
  acceptedFriendOptions,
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

  const [profile, shiftTypes, rows, shares, colorPrefs] = await Promise.all([
    getProfile(session.user.id),
    getShiftTypes(session.user.id),
    getFriendshipsForUser(session.user.id),
    getScheduleShares(session.user.id),
    getColorPrefs(session.user.id),
  ]);
  if (!profile) redirect("/login");

  return (
    <ProfileClient
      profile={profile}
      shiftTypes={shiftTypes}
      friends={acceptedFriendOptions(rows, session.user.id)}
      shares={shares}
      colorPrefs={colorPrefs}
      showOcrDebug={canViewOcrDebug(profile.email, profile.display_name)}
    />
  );
}
