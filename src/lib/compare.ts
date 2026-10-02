import type { ComparePerson, Shift, ShareGranularity } from "@/lib/types";
import { isOffShift, toDateKey } from "@/lib/calendar";
import { eachDayOfInterval, parseISO } from "date-fns";

export function applyGranularity(
  shifts: Shift[],
  granularity: ShareGranularity,
): Shift[] {
  if (granularity === "hidden") return [];
  if (granularity === "full") return shifts;
  return shifts.map((s) => ({
    ...s,
    start_time: null,
    end_time: null,
    note: null,
    assignment: null,
    shift_type: s.shift_type
      ? {
          ...s.shift_type,
          label: s.shift_type.is_off ? "Off" : "Busy",
          key: s.shift_type.is_off ? "off" : "busy",
        }
      : undefined,
  }));
}

export function findFreeTogetherDays(
  people: ComparePerson[],
  startDate: string,
  endDate: string,
  minFree = people.length,
): string[] {
  if (people.length === 0) return [];
  const days = eachDayOfInterval({
    start: parseISO(startDate),
    end: parseISO(endDate),
  });

  return days
    .filter((d) => {
      const key = toDateKey(d);
      const freeCount = people.filter((p) => {
        const shift = p.shifts.find((s) => s.date === key);
        return isOffShift(shift);
      }).length;
      return freeCount >= minFree;
    })
    .map(toDateKey);
}

export function allOffOnDay(people: ComparePerson[], date: string): boolean {
  return people.every((p) => {
    const shift = p.shifts.find((s) => s.date === date);
    return isOffShift(shift);
  });
}
