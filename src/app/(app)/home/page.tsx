import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getProfile, getShiftsForRange, getUpcomingWindow } from "@/lib/data";
import { FeedbackPrompt } from "@/components/FeedbackPrompt";
import { HomeRoster } from "@/components/HomeRoster";

export default async function HomePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { from, to } = getUpcomingWindow(new Date());
  const [profile, myShifts] = await Promise.all([
    getProfile(session.user.id),
    getShiftsForRange(session.user.id, from, to),
  ]);
  if (!profile) redirect("/login");

  return (
    <div style={{ display: "grid", gap: "1.15rem" }}>
      <header>
        <p style={{ margin: 0, color: "var(--teal)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", fontSize: "0.72rem" }}>
          {profile.unit || profile.hospital || "Your floor"}
        </p>
        <h1 className="brand-mark" style={{ margin: "0.25rem 0 0", fontSize: "clamp(2.1rem, 9vw, 2.6rem)" }}>
          Syncopals
        </h1>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: "0.75rem",
            marginTop: "0.45rem",
          }}
        >
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>
            Hey {profile.display_name.split(" ")[0]} — here&apos;s what&apos;s coming up.
          </p>
          <FeedbackPrompt />
        </div>
      </header>

      <HomeRoster myShifts={myShifts} />
    </div>
  );
}
