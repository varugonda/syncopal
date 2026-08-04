export const PERSON_COLORS = [
  "#2a9d8f",
  "#e76f51",
  "#457b9d",
  "#e9c46a",
  "#9b5de5",
  "#00bbf9",
  "#f4a261",
  "#264653",
];

export const SHIFT_SYNONYMS: Record<string, string[]> = {
  day: ["day", "days", "d", "7a-7p", "7a7p", "0700-1900", "7-7d", "am"],
  evening: ["evening", "eve", "e", "3p-11p", "1500-2300", "p"],
  night: ["night", "nights", "n", "7p-7a", "7p7a", "1900-0700", "noc", "noct"],
  mid: ["mid", "mids", "11a-11p", "1100-2300"],
  off: ["off", "offday", "off-day", "x", "free", "—", "-", ""],
  on_call: ["oncall", "on-call", "oc", "call"],
  vacation: ["vacation", "pto", "pto/vac", "vac", "leave"],
  pending: ["pending", "requested", "request", "awaiting"],
  sick: ["sick", "callout", "call-out", "fmla"],
  education: ["education", "edu", "ce", "class", "training", "orient"],
};

export function matchShiftKey(raw: string): string | null {
  const normalized = raw
    .toLowerCase()
    .replace(/[^a-z0-9\-:/]/g, "")
    .trim();

  if (!normalized) return "off";

  for (const [key, synonyms] of Object.entries(SHIFT_SYNONYMS)) {
    if (synonyms.some((s) => s && (normalized === s || normalized.includes(s)))) {
      return key;
    }
  }

  // Time range heuristics
  if (/\d{1,2}\s*[ap]?\s*[-–]\s*\d{1,2}/i.test(raw)) {
    const lower = raw.toLowerCase();
    if (lower.includes("p") && lower.includes("a") && /7\s*p/.test(lower)) return "night";
    if (/7\s*a/.test(lower)) return "day";
    return "custom";
  }

  return null;
}

export function parseTimeRange(raw: string): { start: string | null; end: string | null } {
  const match = raw.match(
    /(\d{1,2})(?::(\d{2}))?\s*([ap]m?)?\s*[-–]\s*(\d{1,2})(?::(\d{2}))?\s*([ap]m?)?/i,
  );
  if (!match) return { start: null, end: null };

  const to24 = (h: string, m: string | undefined, ampm: string | undefined) => {
    let hour = parseInt(h, 10);
    const min = m ?? "00";
    const ap = (ampm ?? "").toLowerCase();
    if (ap.startsWith("p") && hour < 12) hour += 12;
    if (ap.startsWith("a") && hour === 12) hour = 0;
    return `${String(hour).padStart(2, "0")}:${min}`;
  };

  return {
    start: to24(match[1], match[2], match[3]),
    end: to24(match[4], match[5], match[6]),
  };
}
