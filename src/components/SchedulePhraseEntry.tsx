"use client";

import { useMemo, useState } from "react";
import { endOfMonth, format, startOfMonth } from "date-fns";
import type { WeekStartsOn } from "@/lib/calendar";
import {
  parseSchedulePhrase,
  type ParsedScheduleDay,
  type ScheduleParseResult,
} from "@/lib/parse-schedule-phrase";
import type { ShiftType } from "@/lib/types";

type Props = {
  shiftTypes: ShiftType[];
  anchor: Date;
  startDate: string | null;
  weekStartsOn: WeekStartsOn;
  occupiedDates: string[];
  onSave: (days: ParsedScheduleDay[]) => Promise<void>;
};

function dateFromKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

function shortTime(value: string): string {
  const [hour, minute] = value.split(":").map(Number);
  const suffix = hour >= 12 ? "p" : "a";
  const h12 = hour % 12 || 12;
  if (!minute) return `${h12}${suffix}`;
  return `${h12}:${String(minute).padStart(2, "0")}${suffix}`;
}

function sequenceStart(anchor: Date, startDate: string | null): Date {
  if (startDate) return dateFromKey(startDate);
  const today = startOfDaySafe(new Date());
  const start = startOfMonth(anchor);
  const end = endOfMonth(anchor);
  if (today >= start && today <= end) return today;
  return start;
}

function startOfDaySafe(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function saveLabel(days: ParsedScheduleDay[]): string {
  const clears = days.filter((day) => day.action === "clear").length;
  const noun = days.length === 1 ? "day" : "days";
  if (clears === days.length) return `Clear ${days.length} ${noun}`;
  if (clears > 0) return `Apply ${days.length} ${noun}`;
  return `Save ${days.length} ${noun}`;
}

function timeLabel(start: string | null, end: string | null): string | null {
  if (!start && !end) return null;
  return [start, end]
    .filter((value): value is string => Boolean(value))
    .map(shortTime)
    .join("–");
}

export function SchedulePhraseEntry({
  shiftTypes,
  anchor,
  startDate,
  weekStartsOn,
  occupiedDates,
  onSave,
}: Props) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<ScheduleParseResult | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const occupied = useMemo(() => new Set(occupiedDates), [occupiedDates]);
  const start = sequenceStart(anchor, startDate);

  function preview() {
    const phrase = text.trim();
    if (!phrase) {
      setResult(null);
      setFormError("Type a schedule phrase.");
      return;
    }
    setFormError(null);
    setResult(
      parseSchedulePhrase(phrase, {
        shiftTypes,
        anchor,
        startDate: startDate ? start : null,
        weekStartsOn,
      }),
    );
  }

  async function save() {
    if (!result || result.days.length === 0) return;
    setSaving(true);
    setFormError(null);
    try {
      await onSave(result.days);
      setText("");
      setResult(null);
    } catch {
      setFormError("Couldn't save those days. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const count = result?.days.length ?? 0;

  return (
    <section className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
      <div className="field">
        <label htmlFor="schedule-phrase">Add from a phrase</label>
        <textarea
          id="schedule-phrase"
          rows={3}
          value={text}
          placeholder="put me on night shift for the next two weekends"
          onChange={(event) => {
            setText(event.target.value);
            setResult(null);
            setFormError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              preview();
            }
          }}
        />
      </div>
      <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.8rem" }}>
        Letter codes like D D N N off start on {format(start, "EEE, MMM d")}.
        {startDate ? "" : " Tap a day first to change that."}
      </p>
      <button type="button" className="btn btn-secondary" onClick={preview} disabled={saving}>
        Preview days
      </button>

      {formError && (
        <p style={{ margin: 0, color: "var(--danger)", fontSize: "0.85rem" }}>{formError}</p>
      )}

      {result && (result.errors.length > 0 || result.days.length > 0) && (
        <div style={{ display: "grid", gap: "0.55rem" }} aria-live="polite">
          {result.errors.map((error) => (
            <p key={error.message} style={{ margin: 0, color: "var(--danger)", fontSize: "0.85rem" }}>
              {error.message}
            </p>
          ))}
          {result.days.map((day) => {
            const when = timeLabel(day.start_time, day.end_time);
            const clearing = day.action === "clear";
            const detail = clearing
              ? occupied.has(day.date)
                ? "Clear · removes current shift"
                : "Clear · nothing scheduled"
              : [
                  day.shift_label,
                  when,
                  day.assignment_label,
                  occupied.has(day.date) ? "replaces current shift" : "",
                ]
                  .filter(Boolean)
                  .join(" · ");
            return (
              <div
                key={day.date}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "0.75rem",
                  alignItems: "center",
                }}
              >
                <div>
                  <strong>{format(dateFromKey(day.date), "EEE, MMM d")}</strong>
                  <p style={{ margin: "0.15rem 0 0", color: "var(--ink-muted)", fontSize: "0.85rem" }}>
                    {detail}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: "0.4rem 0.7rem", fontSize: "0.8rem" }}
                  onClick={() =>
                    setResult((current) =>
                      current
                        ? { ...current, days: current.days.filter((row) => row.date !== day.date) }
                        : current,
                    )
                  }
                >
                  Remove
                </button>
              </div>
            );
          })}
          {count > 0 && (
            <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving}>
              {saving ? "Saving…" : saveLabel(result.days)}
            </button>
          )}
        </div>
      )}

      {result && result.days.length === 0 && result.errors.length === 0 && (
        <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.85rem" }}>
          Nothing to add from that phrase.
        </p>
      )}
    </section>
  );
}
