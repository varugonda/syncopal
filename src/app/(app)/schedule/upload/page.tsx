import { redirect } from "next/navigation";
import { OcrUploadClient } from "@/components/OcrUploadClient";
import { auth } from "@/lib/auth";
import { getProfile, getShiftTypes } from "@/lib/data";

export default async function UploadPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const [shiftTypes, profile] = await Promise.all([
    getShiftTypes(session.user.id),
    getProfile(session.user.id),
  ]);
  return (
    <OcrUploadClient
      shiftTypes={shiftTypes}
      userId={session.user.id}
      weekStartsOnPref={profile?.week_starts_on ?? "sunday"}
    />
  );
}
