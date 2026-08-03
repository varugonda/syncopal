"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarMonth } from "@/components/CalendarMonth";
import { PERSON_COLORS } from "@/lib/shift-dictionary";
import { findFreeTogetherDays, allOffOnDay } from "@/lib/compare";
import { shiftsByDate } from "@/lib/calendar";
import { loadComparePersonAction } from "@/lib/actions";
import type { ComparePerson, Profile } from "@/lib/types";
import { addMonths, endOfMonth, format, startOfMonth } from "date-fns";
import { X } from "lucide-react";

type FriendOption = { id: string; display_name: string };

export function CompareClient({
  userId,
  myProfile,
  friends,
  initialSelectedIds,
  groupMemberIds,
}: {
  userId: string;
  myProfile: Profile;
  friends: FriendOption[];
  initialSelectedIds: string[];
  groupMemberIds: string[];
}) {
  const searchParams = useSearchParams();
  const [month, setMonth] = useState(new Date());
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const set = new Set([...initialSelectedIds, ...groupMemberIds, userId]);
    return Array.from(set);
  });
  const [people, setPeople] = useState<ComparePerson[]>([]);
  const [minFree, setMinFree] = useState(2);
  const [showFreeOnly, setShowFreeOnly] = useState(false);
  const [dayDetail, setDayDetail] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const u = searchParams.get("u");
    if (u) {
      setSelectedIds((prev) => Array.from(new Set([...prev, userId, u])));
    }
  }, [searchParams, userId]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      const from = format(startOfMonth(month), "yyyy-MM-dd");
      const to = format(endOfMonth(addMonths(month, 0)), "yyyy-MM-dd");
      const nextPeople: ComparePerson[] = [];
      let colorIdx = 0;

      for (const id of selectedIds) {
        const person = await loadComparePersonAction(id, from, to);
        if (!person) continue;
        nextPeople.push({
          ...person,
          display_name:
            id === userId ? `${myProfile.display_name} (you)` : person.display_name,
          color: PERSON_COLORS[colorIdx % PERSON_COLORS.length],
        });
        colorIdx += 1;
      }

      setPeople(nextPeople);
      setLoading(false);
    })();
  }, [selectedIds, month, userId, myProfile.display_name]);

  const freeDates = useMemo(() => {
    if (people.length < 2) return new Set<string>();
    const from = format(startOfMonth(month), "yyyy-MM-dd");
    const to = format(endOfMonth(month), "yyyy-MM-dd");
    return new Set(
      findFreeTogetherDays(people, from, to, Math.min(minFree, people.length)),
    );
  }, [people, month, minFree]);

  const myMap = useMemo(() => {
    const me = people.find((p) => p.id === userId);
    return shiftsByDate(me?.shifts ?? []);
  }, [people, userId]);

  const detailPeople = dayDetail
    ? people.map((p) => ({
        ...p,
        shift: p.shifts.find((s) => s.date === dayDetail),
      }))
    : [];

  function toggleFriend(id: string) {
    if (id === userId) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <header>
        <h1 className="brand-mark" style={{ margin: 0, fontSize: "2rem" }}>
          Compare
        </h1>
        <p style={{ margin: "0.35rem 0 0", color: "var(--ink-muted)" }}>
          Overlay multiple schedules and find free-together days.
        </p>
      </header>

      <div className="panel" style={{ padding: "0.9rem", display: "grid", gap: "0.65rem" }}>
        <p style={{ margin: 0, fontWeight: 600, fontSize: "0.9rem" }}>Who to include</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
          <span className="chip" style={{ borderColor: "var(--accent)" }}>
            <span className="dot" style={{ background: PERSON_COLORS[0] }} /> You
          </span>
          {friends.map((f, i) => {
            const on = selectedIds.includes(f.id);
            return (
              <button
                key={f.id}
                type="button"
                className="chip"
                style={{
                  cursor: "pointer",
                  background: on ? "rgba(46,196,182,0.18)" : undefined,
                  borderColor: on ? "var(--teal)" : undefined,
                }}
                onClick={() => toggleFriend(f.id)}
              >
                <span
                  className="dot"
                  style={{ background: PERSON_COLORS[(i + 1) % PERSON_COLORS.length] }}
                />
                {f.display_name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="panel" style={{ padding: "0.9rem", display: "grid", gap: "0.65rem" }}>
        <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}>
          <span style={{ fontSize: "0.9rem" }}>Min free people</span>
          <input
            type="range"
            min={1}
            max={Math.max(people.length, 2)}
            value={Math.min(minFree, Math.max(people.length, 1))}
            onChange={(e) => setMinFree(Number(e.currentTarget.value))}
          />
          <strong>{Math.min(minFree, people.length || 1)}</strong>
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.9rem" }}>
          <input
            type="checkbox"
            checked={showFreeOnly}
            onChange={(e) => setShowFreeOnly(e.currentTarget.checked)}
          />
          Highlight free-together days ({freeDates.size} this month)
        </label>
      </div>

      {loading ? (
        <p style={{ color: "var(--ink-muted)" }}>Loading schedules…</p>
      ) : (
        <CalendarMonth
          month={month}
          onMonthChange={setMonth}
          shiftsByDate={myMap}
          comparePeople={people}
          freeTogetherDates={showFreeOnly ? freeDates : undefined}
          onSelectDate={setDayDetail}
        />
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
        {people.map((p) => (
          <span key={p.id} className="chip">
            <span className="dot" style={{ background: p.color }} />
            {p.display_name}
            {p.granularity === "busy_free" ? " · busy/free" : ""}
          </span>
        ))}
      </div>

      {dayDetail && (
        <>
          <div className="sheet-backdrop" onClick={() => setDayDetail(null)} />
          <div className="sheet" role="dialog">
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
              <h3 className="brand-mark" style={{ margin: 0, fontSize: "1.3rem" }}>
                {dayDetail}
              </h3>
              <button type="button" className="btn btn-secondary" style={{ padding: "0.45rem" }} onClick={() => setDayDetail(null)}>
                <X size={16} />
              </button>
            </div>
            {allOffOnDay(people, dayDetail) && people.length > 1 && (
              <p style={{ color: "var(--teal)", marginTop: 0 }}>Everyone selected is free</p>
            )}
            <div style={{ display: "grid", gap: "0.55rem" }}>
              {detailPeople.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "0.5rem",
                    padding: "0.65rem",
                    borderRadius: 12,
                    background: "rgba(0,0,0,0.22)",
                  }}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="dot" style={{ background: p.color }} />
                    {p.display_name}
                  </span>
                  <strong>
                    {p.shift?.shift_type?.label ?? "Off"}
                    {p.shift?.start_time
                      ? ` · ${String(p.shift.start_time).slice(0, 5)}–${String(p.shift.end_time ?? "").slice(0, 5)}`
                      : ""}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
