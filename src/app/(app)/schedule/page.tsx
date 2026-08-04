import { redirect } from "next/navigation";
import { ScheduleClient } from "@/components/ScheduleClient";
import { auth } from "@/lib/auth";
import { getMonthWindow, getProfile, getShiftTypes, getShiftsForRange } from "@/lib/data";

export default async function SchedulePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { from, to } = await getMonthWindow();
  const [shifts, shiftTypes, profile] = await Promise.all([
    getShiftsForRange(session.user.id, from, to),
    getShiftTypes(session.user.id),
    getProfile(session.user.id),
  ]);

  return (
    <ScheduleClient
      initialShifts={shifts}
      shiftTypes={shiftTypes}
      userId={session.user.id}
      defaultShiftTypeId={profile?.default_shift_type_id ?? null}
      weekStartsOnPref={profile?.week_starts_on ?? "sunday"}
    />
  );
}
