"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { findFreeTogetherDays } from "@/lib/compare";
import type { ComparePerson, Shift } from "@/lib/types";

function localTodayKey() {
  // Device-local calendar date (not UTC server date)
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  return `${y}-${m}-${d}`;
}

function todayStatusLabel(shift: Shift | undefined) {
  if (!shift) return "unscheduled";
  return shift.shift_type?.label ?? "Shift";
}

export function HomeRoster({
  myShifts,
  people,
  rangeTo,
}: {
  myShifts: Shift[];
  people: ComparePerson[];
  rangeTo: string;
}) {
  const [todayKey, setTodayKey] = useState<string | null>(null);

  useEffect(() => {
    setTodayKey(localTodayKey());
  }, []);

  const todayShift = useMemo(() => {
    if (!todayKey) return undefined;
    return myShifts.find((s) => s.date === todayKey);
  }, [myShifts, todayKey]);

  const upcoming = useMemo(() => {
    if (!todayKey) return [];
    return myShifts
      .filter((s) => s.date >= todayKey && !s.shift_type?.is_off)
      .slice(0, 4);
  }, [myShifts, todayKey]);

  const freeTogether = useMemo(() => {
    if (!todayKey || people.length < 2) return [];
    return findFreeTogetherDays(people, todayKey, rangeTo, people.length).slice(0, 5);
  }, [people, todayKey, rangeTo]);

  return (
    <>
      <section className="panel" style={{ padding: "1rem" }}>
        <h2 style={{ margin: "0 0 0.65rem", fontSize: "1.05rem" }}>Today</h2>
        <p style={{ margin: 0 }}>
          You&apos;re{" "}
          <strong>{todayKey ? todayStatusLabel(todayShift) : "…"}</strong>
          {todayShift?.start_time
            ? ` · ${todayShift.start_time.slice(0, 5)}–${todayShift.end_time?.slice(0, 5)}`
            : ""}
        </p>
      </section>

      <section className="panel" style={{ padding: "1rem", display: "grid", gap: "0.7rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Next shifts</h2>
          <Link href="/schedule" style={{ color: "var(--accent-soft)", fontSize: "0.85rem" }}>
            Open schedule
          </Link>
        </div>
        {!todayKey ? (
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>Loading…</p>
        ) : upcoming.length === 0 ? (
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
        ) : !todayKey ? (
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>Loading…</p>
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
    </>
  );
}
