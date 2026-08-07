import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import type { Shift } from "@/lib/types";

export type WeekStartsOn = 0 | 1;

export function weekStartsOnFromPref(pref: "sunday" | "monday" | null | undefined): WeekStartsOn {
  return pref === "monday" ? 1 : 0;
}

export function monthMatrix(anchor: Date, weekStartsOn: WeekStartsOn = 0): Date[][] {
  const start = startOfWeek(startOfMonth(anchor), { weekStartsOn });
  const end = endOfWeek(endOfMonth(anchor), { weekStartsOn });
  const days = eachDayOfInterval({ start, end });
  const weeks: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }
  return weeks;
}

export function weekDays(anchor: Date, weekStartsOn: WeekStartsOn = 0): Date[] {
  const start = startOfWeek(anchor, { weekStartsOn });
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function dowLabels(weekStartsOn: WeekStartsOn): string[] {
  const labels = ["S", "M", "T", "W", "T", "F", "S"];
  if (weekStartsOn === 1) {
    return [...labels.slice(1), labels[0]!];
  }
  return labels;
}

export function toDateKey(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

/** Normalize DB/RSC date values to `yyyy-MM-dd` for calendar lookups. */
export function normalizeDateKey(value: string | Date): string {
  if (value instanceof Date) return toDateKey(value);
  // Prefer the calendar date prefix; ISO timestamps still start with yyyy-MM-dd.
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match?.[1] ?? value;
}

export function parseMonthKey(monthKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || month < 1 || month > 12) return null;
  return new Date(year, month - 1, 1);
}

export function toMonthKey(d: Date): string {
  return format(d, "yyyy-MM");
}

export function shiftsByDate(shifts: Shift[]): Map<string, Shift> {
  const map = new Map<string, Shift>();
  for (const s of shifts) map.set(normalizeDateKey(s.date), s);
  return map;
}

export function isOffShift(shift: Shift | undefined): boolean {
  if (!shift) return true;
  return Boolean(shift.shift_type?.is_off);
}

export { isSameDay, isSameMonth, format };
