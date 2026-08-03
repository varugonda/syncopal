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

export function monthMatrix(anchor: Date): Date[][] {
  const start = startOfWeek(startOfMonth(anchor), { weekStartsOn: 0 });
  const end = endOfWeek(endOfMonth(anchor), { weekStartsOn: 0 });
  const days = eachDayOfInterval({ start, end });
  const weeks: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }
  return weeks;
}

export function weekDays(anchor: Date): Date[] {
  const start = startOfWeek(anchor, { weekStartsOn: 0 });
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function toDateKey(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

export function shiftsByDate(shifts: Shift[]): Map<string, Shift> {
  const map = new Map<string, Shift>();
  for (const s of shifts) map.set(s.date, s);
  return map;
}

export function isOffShift(shift: Shift | undefined): boolean {
  if (!shift) return true;
  return Boolean(shift.shift_type?.is_off);
}

export { isSameDay, isSameMonth, format };
