"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  format,
  isSameDay,
  isSameMonth,
  monthMatrix,
  toDateKey,
  weekDays,
  dowLabels,
  type WeekStartsOn,
} from "@/lib/calendar";
import type { ComparePerson, Shift } from "@/lib/types";
import { assignmentAbbr, assignmentLabel } from "@/lib/shift-assignment";

type Props = {
  month: Date;
  onMonthChange: (d: Date) => void;
  shiftsByDate: Map<string, Shift>;
  selectedDate?: string | null;
  onSelectDate?: (dateKey: string) => void;
  view?: "month" | "week";
  comparePeople?: ComparePerson[];
  freeTogetherDates?: Set<string>;
  weekStartsOn?: WeekStartsOn;
};

export function CalendarMonth({
  month,
  onMonthChange,
  shiftsByDate,
  selectedDate,
  onSelectDate,
  view = "month",
  comparePeople = [],
  freeTogetherDates,
  weekStartsOn = 0,
}: Props) {
  const weeks = view === "month" ? monthMatrix(month, weekStartsOn) : [weekDays(month, weekStartsOn)];
  const today = new Date();
  const dow = dowLabels(weekStartsOn);

  const shiftPrev = () => {
    const d = new Date(month);
    if (view === "week") d.setDate(d.getDate() - 7);
    else d.setMonth(d.getMonth() - 1);
    onMonthChange(d);
  };

  const shiftNext = () => {
    const d = new Date(month);
    if (view === "week") d.setDate(d.getDate() + 7);
    else d.setMonth(d.getMonth() + 1);
    onMonthChange(d);
  };

  return (
    <div className="panel" style={{ padding: "0.9rem" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "0.75rem",
        }}
      >
        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: "0.55rem" }}
          onClick={shiftPrev}
          aria-label="Previous"
        >
          <ChevronLeft size={18} />
        </button>
        <h2 className="brand-mark" style={{ fontSize: "1.25rem", margin: 0 }}>
          {format(month, view === "week" ? "MMM d" : "MMMM yyyy")}
        </h2>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: "0.55rem" }}
          onClick={shiftNext}
          aria-label="Next"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="cal-grid" style={{ marginBottom: "0.35rem" }}>
        {dow.map((d, i) => (
          <div
            key={`${d}-${i}`}
            style={{
              textAlign: "center",
              fontSize: "0.7rem",
              color: "var(--ink-muted)",
              fontWeight: 700,
            }}
          >
            {d}
          </div>
        ))}
      </div>

      {weeks.map((week, wi) => (
        <div className="cal-grid" key={wi} style={{ marginBottom: "0.35rem" }}>
          {week.map((day) => {
            const key = toDateKey(day);
            const shift = shiftsByDate.get(key);
            const muted = view === "month" && !isSameMonth(day, month);
            const selected = selectedDate === key;
            const free = freeTogetherDates?.has(key);
            const color = shift?.shift_type?.color ?? "transparent";

            return (
              <button
                type="button"
                key={key}
                className={`cal-cell ${muted ? "muted" : ""} ${isSameDay(day, today) ? "today" : ""} ${selected ? "selected" : ""} ${free ? "free-together" : ""}`}
                onClick={() => onSelectDate?.(key)}
              >
                <span style={{ fontSize: "0.75rem", fontWeight: 700 }}>
                  {format(day, "d")}
                </span>
                {comparePeople.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
                    {comparePeople.map((p) => {
                      const ps = p.shifts.find((s) => s.date === key);
                      if (!ps || ps.shift_type?.is_off) return null;
                      return (
                        <span
                          key={p.id}
                          className="dot"
                          style={{ background: p.color }}
                          title={p.display_name}
                        />
                      );
                    })}
                  </div>
                ) : shift && !shift.shift_type?.is_off ? (
                  <span
                    title={assignmentLabel(shift.assignment) ?? undefined}
                    style={{
                      display: "flex",
                      flex: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      minHeight: "1.4rem",
                      borderRadius: 8,
                      background: color,
                      marginTop: "0.15rem",
                    }}
                  >
                    {assignmentAbbr(shift.assignment) ? (
                      <span
                        style={{
                          fontSize: "0.55rem",
                          fontWeight: 800,
                          color: "#fff",
                          letterSpacing: "0.03em",
                          lineHeight: 1,
                          textTransform: "uppercase",
                        }}
                      >
                        {assignmentAbbr(shift.assignment)}
                      </span>
                    ) : null}
                  </span>
                ) : shift?.shift_type?.is_off ? (
                  <span
                    style={{
                      fontSize: "0.55rem",
                      color: "var(--ink-muted)",
                      marginTop: "auto",
                    }}
                  >
                    {shift.shift_type.key === "pending"
                      ? "Pending"
                      : shift.shift_type.key === "vacation"
                        ? "Vac"
                        : "Off"}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
