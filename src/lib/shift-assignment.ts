/** Optional role/assignment overlay on a day (separate from day/night shift type). */

export const SHIFT_ASSIGNMENTS = [
  { key: "charge", label: "Charge", abbr: "CRG" },
  { key: "preceptor", label: "Preceptor", abbr: "PRE" },
  { key: "management", label: "Management", abbr: "MGT" },
  { key: "overtime", label: "Overtime", abbr: "OT" },
  { key: "project_time", label: "Project time", abbr: "PJT" },
  { key: "other", label: "Other", abbr: "OTH" },
] as const;

export type ShiftAssignmentKey = (typeof SHIFT_ASSIGNMENTS)[number]["key"];

export function isShiftAssignmentKey(value: string): value is ShiftAssignmentKey {
  return SHIFT_ASSIGNMENTS.some((a) => a.key === value);
}

export function assignmentAbbr(key: string | null | undefined): string | null {
  if (!key) return null;
  return SHIFT_ASSIGNMENTS.find((a) => a.key === key)?.abbr ?? null;
}

export function assignmentLabel(key: string | null | undefined): string | null {
  if (!key) return null;
  return SHIFT_ASSIGNMENTS.find((a) => a.key === key)?.label ?? null;
}
