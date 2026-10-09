"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { CalendarMonth } from "@/components/CalendarMonth";
import { PERSON_COLORS } from "@/lib/shift-dictionary";
import { findFreeTogetherDays, allOffOnDay } from "@/lib/compare";
import { shiftsByDate, weekStartsOnFromPref, type WeekStartsOn } from "@/lib/calendar";
import { loadComparePeopleAction } from "@/lib/actions";
import { usePullToRefresh } from "@/components/PullToRefresh";
import type { ComparePerson, Profile } from "@/lib/types";
import { endOfMonth, format, startOfMonth } from "date-fns";
import { X } from "lucide-react";

type FriendOption = { id: string; display_name: string };

const DOUBLE_TAP_MS = 350;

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
  const weekStartsOn: WeekStartsOn = weekStartsOnFromPref(myProfile.week_starts_on);
  const friendsByName = useMemo(
    () =>
      [...friends].sort((a, b) =>
        a.display_name.localeCompare(b.display_name, undefined, { sensitivity: "base" }),
      ),
    [friends],
  );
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
  const [reloadKey, setReloadKey] = useState(0);
  const [mounted, setMounted] = useState(false);
  const lastYouTapAt = useRef(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  const colorForPerson = useCallback(
    (id: string): string => {
      if (id === userId) return PERSON_COLORS[0]!;
      const friendIdx = friends.findIndex((f) => f.id === id);
      if (friendIdx >= 0) {
        return PERSON_COLORS[(friendIdx + 1) % PERSON_COLORS.length]!;
      }
      const extras = selectedIds.filter(
        (sid) => sid !== userId && !friends.some((f) => f.id === sid),
      );
      const extraIdx = extras.indexOf(id);
      return PERSON_COLORS[
        (friends.length + 1 + Math.max(0, extraIdx)) % PERSON_COLORS.length
      ]!;
    },
    [friends, selectedIds, userId],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const from = format(startOfMonth(month), "yyyy-MM-dd");
        const to = format(endOfMonth(month), "yyyy-MM-dd");
        const loaded = await loadComparePeopleAction(selectedIds, from, to);
        if (cancelled) return;
        setPeople(
          loaded.map((person) => ({
            ...person,
            display_name:
              person.id === userId ? `${myProfile.display_name} (you)` : person.display_name,
            color: colorForPerson(person.id),
          })),
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedIds, month, userId, myProfile.display_name, reloadKey, colorForPerson]);

  usePullToRefresh(() => {
    setReloadKey((k) => k + 1);
  });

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

  function onYouTap() {
    const now = Date.now();
    if (now - lastYouTapAt.current <= DOUBLE_TAP_MS) {
      lastYouTapAt.current = 0;
      setSelectedIds((prev) =>
        prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
      );
      return;
    }
    lastYouTapAt.current = now;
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
          <button
            type="button"
            className="chip"
            aria-pressed={selectedIds.includes(userId)}
            title={
              selectedIds.includes(userId)
                ? "Double-tap to leave yourself out"
                : "Double-tap to include yourself"
            }
            style={{
              cursor: "pointer",
              touchAction: "manipulation",
              userSelect: "none",
              background: selectedIds.includes(userId)
                ? "rgba(46,196,182,0.18)"
                : undefined,
              borderColor: selectedIds.includes(userId) ? "var(--teal)" : undefined,
            }}
            onClick={onYouTap}
          >
            <span className="dot" style={{ background: colorForPerson(userId) }} /> You
          </button>
          {friendsByName.map((f) => {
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
                  style={{ background: colorForPerson(f.id) }}
                />
                {f.display_name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.9rem" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Free together</h2>
          <p style={{ margin: "0.3rem 0 0", color: "var(--ink-muted)", fontSize: "0.9rem" }}>
            Find days when enough of your crew is off.
          </p>
        </div>

        <div style={{ display: "grid", gap: "0.4rem" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: "0.75rem",
            }}
          >
            <label htmlFor="min-free" style={{ fontSize: "0.9rem", color: "var(--ink-muted)" }}>
              Minimum free
            </label>
            <strong style={{ fontVariantNumeric: "tabular-nums" }}>
              {Math.min(minFree, people.length || 1)}
              <span style={{ fontWeight: 500, color: "var(--ink-muted)" }}>
                {" "}
                of {Math.max(people.length, 1)}
              </span>
            </strong>
          </div>
          <input
            id="min-free"
            type="range"
            min={1}
            max={Math.max(people.length, 2)}
            value={Math.min(minFree, Math.max(people.length, 1))}
            onChange={(e) => setMinFree(Number(e.currentTarget.value))}
            style={{ width: "100%", accentColor: "var(--teal)" }}
          />
        </div>

        <button
          type="button"
          onClick={() => setShowFreeOnly((v) => !v)}
          aria-pressed={showFreeOnly}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            width: "100%",
            margin: 0,
            padding: "0.75rem 0.85rem",
            borderRadius: 12,
            border: `1px solid ${showFreeOnly ? "var(--teal)" : "var(--line)"}`,
            background: showFreeOnly ? "rgba(46,196,182,0.14)" : "rgba(0,0,0,0.18)",
            color: "inherit",
            cursor: "pointer",
            textAlign: "left",
          }}
        >
          <span style={{ display: "grid", gap: "0.15rem" }}>
            <strong style={{ fontSize: "0.92rem" }}>Highlight free days</strong>
            <span style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
              {people.length < 2
                ? "Add friends to compare"
                : `${freeDates.size} day${freeDates.size === 1 ? "" : "s"} this month`}
            </span>
          </span>
          <span
            aria-hidden
            style={{
              width: 42,
              height: 26,
              borderRadius: 999,
              padding: 3,
              background: showFreeOnly ? "var(--teal)" : "rgba(243,247,246,0.18)",
              flexShrink: 0,
              transition: "background 0.15s ease",
            }}
          >
            <span
              style={{
                display: "block",
                width: 20,
                height: 20,
                borderRadius: 999,
                background: "#fff",
                transform: showFreeOnly ? "translateX(16px)" : "translateX(0)",
                transition: "transform 0.15s ease",
              }}
            />
          </span>
        </button>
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
          weekStartsOn={weekStartsOn}
          onSelectDate={setDayDetail}
        />
      )}

      {dayDetail &&
        mounted &&
        createPortal(
          <>
            <div className="sheet-backdrop" onClick={() => setDayDetail(null)} />
            <div className="sheet" role="dialog" aria-modal="true">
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
          </>,
          document.body,
        )}
    </div>
  );
}
