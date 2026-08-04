import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
  getFriendshipsForUser,
  getMonthWindow,
  getProfile,
  getShiftsForRange,
} from "@/lib/data";
import type { ComparePerson } from "@/lib/types";
import { PERSON_COLORS } from "@/lib/shift-dictionary";
import { canViewSchedule } from "@/lib/permissions";
import { HomeRoster } from "@/components/HomeRoster";

export default async function HomePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const profile = await getProfile(session.user.id);
  if (!profile) redirect("/login");

  const { from, to } = await getMonthWindow(new Date());
  const myShifts = await getShiftsForRange(session.user.id, from, to);

  const rows = await getFriendshipsForUser(session.user.id);
  const friendProfiles = rows
    .filter((f) => f.friendship.status === "accepted")
    .map((f) =>
      f.friendship.requester_id === session.user.id ? f.addressee : f.requester,
    )
    .slice(0, 4);

  const people: ComparePerson[] = [
    {
      id: session.user.id,
      display_name: profile.display_name,
      color: PERSON_COLORS[0],
      shifts: myShifts,
      granularity: "full",
    },
  ];

  for (let i = 0; i < friendProfiles.length; i++) {
    const fp = friendProfiles[i];
    const allowed = await canViewSchedule(fp.id, session.user.id);
    if (!allowed) continue;
    const shifts = await getShiftsForRange(fp.id, from, to);
    people.push({
      id: fp.id,
      display_name: fp.display_name,
      color: PERSON_COLORS[(i + 1) % PERSON_COLORS.length],
      shifts,
      granularity: "full",
    });
  }

  return (
    <div style={{ display: "grid", gap: "1.15rem" }}>
      <header>
        <p style={{ margin: 0, color: "var(--teal)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", fontSize: "0.72rem" }}>
          {profile.unit || profile.hospital || "Your floor"}
        </p>
        <h1 className="brand-mark" style={{ margin: "0.25rem 0 0", fontSize: "clamp(2.1rem, 9vw, 2.6rem)" }}>
          Syncopal
        </h1>
        <p style={{ margin: "0.45rem 0 0", color: "var(--ink-muted)" }}>
          Hey {profile.display_name.split(" ")[0]} — here&apos;s what&apos;s coming up.
        </p>
      </header>

      <HomeRoster myShifts={myShifts} people={people} rangeTo={to} />
    </div>
  );
}
