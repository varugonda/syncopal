import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
  getFriendshipsForUser,
  getMonthWindow,
  getProfile,
  getShiftsForRange,
} from "@/lib/data";
import { findFreeTogetherDays } from "@/lib/compare";
import type { ComparePerson } from "@/lib/types";
import { PERSON_COLORS } from "@/lib/shift-dictionary";
import { format, parseISO } from "date-fns";
import { isOffShift } from "@/lib/calendar";
import { canViewSchedule } from "@/lib/permissions";

export default async function HomePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const profile = await getProfile(session.user.id);
  if (!profile) redirect("/login");

  const { from, to } = await getMonthWindow(new Date());
  const myShifts = await getShiftsForRange(session.user.id, from, to);
  const upcoming = myShifts
    .filter((s) => s.date >= format(new Date(), "yyyy-MM-dd") && !s.shift_type?.is_off)
    .slice(0, 4);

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

  const freeTogether =
    people.length > 1
      ? findFreeTogetherDays(
          people,
          format(new Date(), "yyyy-MM-dd"),
          to,
          people.length,
        ).slice(0, 5)
      : [];

  return (
    <div style={{ display: "grid", gap: "1.15rem" }}>
      <header>
        <p style={{ margin: 0, color: "var(--teal)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", fontSize: "0.72rem" }}>
          {profile.unit || profile.hospital || "Your floor"}
        </p>
        <h1 className="brand-mark" style={{ margin: "0.25rem 0 0", fontSize: "clamp(2.1rem, 9vw, 2.6rem)" }}>
          Shift Happens
        </h1>
        <p style={{ margin: "0.45rem 0 0", color: "var(--ink-muted)" }}>
          Hey {profile.display_name.split(" ")[0]} — here&apos;s what&apos;s coming up.
        </p>
      </header>

      <section className="panel" style={{ padding: "1rem", display: "grid", gap: "0.7rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Next shifts</h2>
          <Link href="/schedule" style={{ color: "var(--accent-soft)", fontSize: "0.85rem" }}>
            Open schedule
          </Link>
        </div>
        {upcoming.length === 0 ? (
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>
            No upcoming shifts logged.{" "}
            <Link href="/schedule" style={{ color: "var(--teal)" }}>
              Add some
            </Link>
          </p>
        ) : (
          upcoming.map((s) => (
            <div
              key={s.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "0.5rem",
                padding: "0.65rem 0.7rem",
                borderRadius: 12,
                background: "rgba(0,0,0,0.2)",
              }}
            >
              <div>
                <strong>{format(parseISO(s.date), "EEE, MMM d")}</strong>
                <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.8rem" }}>
                  {s.start_time?.slice(0, 5)}–{s.end_time?.slice(0, 5)}
                </p>
              </div>
              <span className="chip">
                <span className="dot" style={{ background: s.shift_type?.color ?? "#2a9d8f" }} />
                {s.shift_type?.label ?? "Shift"}
              </span>
            </div>
          ))
        )}
      </section>

      <section className="panel" style={{ padding: "1rem", display: "grid", gap: "0.7rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Free together</h2>
          <Link href="/compare" style={{ color: "var(--accent-soft)", fontSize: "0.85rem" }}>
            Compare
          </Link>
        </div>
        {people.length < 2 ? (
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>
            Add friends to see shared days off.{" "}
            <Link href="/friends" style={{ color: "var(--teal)" }}>
              Invite crew
            </Link>
          </p>
        ) : freeTogether.length === 0 ? (
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>
            No fully shared free days in range — try compare filters.
          </p>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
            {freeTogether.map((d) => (
              <span key={d} className="chip" style={{ borderColor: "var(--teal)" }}>
                {format(parseISO(d), "MMM d")}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="panel" style={{ padding: "1rem" }}>
        <h2 style={{ margin: "0 0 0.65rem", fontSize: "1.05rem" }}>Today</h2>
        {(() => {
          const todayKey = format(new Date(), "yyyy-MM-dd");
          const mine = myShifts.find((s) => s.date === todayKey);
          return (
            <p style={{ margin: 0 }}>
              You&apos;re{" "}
              <strong>
                {isOffShift(mine) ? "off" : mine?.shift_type?.label ?? "unscheduled"}
              </strong>
              {mine?.start_time ? ` · ${mine.start_time.slice(0, 5)}–${mine.end_time?.slice(0, 5)}` : ""}
            </p>
          );
        })()}
      </section>
    </div>
  );
}
