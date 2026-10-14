import { redirect } from "next/navigation";
import { ProfileClient } from "@/components/ProfileClient";
import { auth } from "@/lib/auth";
import { DEVELOPER_EMAIL } from "@/lib/developer";
import {
  acceptedFriendOptions,
  getColorPrefs,
  getFriendshipsForUser,
  getProfile,
  getScheduleShares,
  getShiftTypes,
} from "@/lib/data";

function googleNotice(code: string | undefined) {
  switch (code) {
    case "connected":
      return "Google Calendar connected. Working shifts are on your Syncopals calendar.";
    case "denied":
      return "Google Calendar connection was cancelled.";
    case "timezone":
      return "Set a timezone before connecting Google Calendar.";
    case "token":
      return "Google did not grant ongoing access. Remove Syncopals from your Google account permissions and try again.";
    case "config":
      return "Google Calendar is not set up on this server yet.";
    case "state":
      return "That Google sign-in didn't match this account. Try connecting again.";
    case "invalid_client":
      return "Google rejected the client secret on the server. Check GOOGLE_CLIENT_SECRET and redeploy.";
    case "redirect_uri_mismatch":
      return "The callback address doesn't match Google Cloud. It must be the site address plus /api/google/callback.";
    case "exchange":
      return "Google didn't finish signing you in. Try connecting again.";
    case "calendar":
      return "Google signed you in, but the Syncopal calendar could not be created. Enable the Calendar API, then try again.";
    case "failed":
      return "Could not connect Google Calendar. Try again.";
    default:
      return null;
  }
}

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ google?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const params = await searchParams;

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
      googleNotice={googleNotice(params.google)}
      googleNoticeOk={params.google === "connected"}
      showFeedbackInbox={(profile.email ?? "").toLowerCase() === DEVELOPER_EMAIL}
    />
  );
}
