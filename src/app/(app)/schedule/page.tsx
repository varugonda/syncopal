import { redirect } from "next/navigation";
import { ScheduleClient } from "@/components/ScheduleClient";
import { auth } from "@/lib/auth";
import { toMonthKey } from "@/lib/calendar";
import {
  getMonthWindow,
  getProfile,
  getScheduleFocusMonth,
  getShiftTypes,
  getShiftsForRange,
} from "@/lib/data";

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const params = await searchParams;
  const focusMonth = await getScheduleFocusMonth(session.user.id, params.month);
  const { from, to } = await getMonthWindow(focusMonth);
  const [shifts, shiftTypes, profile] = await Promise.all([
    getShiftsForRange(session.user.id, from, to),
    getShiftTypes(session.user.id),
    getProfile(session.user.id),
  ]);

  const monthKey = toMonthKey(focusMonth);

  return (
    <ScheduleClient
      key={monthKey}
      initialShifts={shifts}
      initialMonthKey={monthKey}
      shiftTypes={shiftTypes}
      userId={session.user.id}
      defaultShiftTypeId={profile?.default_shift_type_id ?? null}
      weekStartsOnPref={profile?.week_starts_on ?? "sunday"}
    />
  );
}
