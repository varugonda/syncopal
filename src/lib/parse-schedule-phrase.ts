/**
 * Turn a nurse-style schedule phrase into shift rows on device.
 * Dates come from chrono-node; shift names, times, and assignments stay local.
 */

import * as chrono from "chrono-node";
import {
  addDays,
  addWeeks,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
  endOfMonth,
} from "date-fns";
import { assignmentLabel } from "@/lib/shift-assignment";
import type { WeekStartsOn } from "@/lib/calendar";
import type { ShiftType } from "@/lib/types";

export type ParsedScheduleDay = {
  date: string;
  /** `set` writes a shift. `clear` deletes the shift on that date. */
  action: "set" | "clear";
  shift_type_id: string;
  shift_label: string;
  start_time: string | null;
  end_time: string | null;
  assignment: string | null;
  assignment_label: string | null;
};

export type ScheduleParseError = {
  text: string;
  message: string;
};

export type ScheduleParseResult = {
  days: ParsedScheduleDay[];
  errors: ScheduleParseError[];
};

export type ParseScheduleOptions = {
  shiftTypes: ShiftType[];
  /** Visible month. Relative dates resolve against this calendar. */
  anchor: Date;
  /** Selected day. Letter-code sequences start here when the phrase has no date. */
  startDate?: Date | null;
  weekStartsOn?: WeekStartsOn;
  now?: Date;
};

const EXTRA_BY_KEY: Record<string, string[]> = {
  day: ["day shift", "days", "day", "d"],
  night: ["night shift", "nights", "nocs", "noc", "night", "n"],
  evening: ["evenings", "evening", "swing", "eves", "eve", "e"],
  off: ["day off", "off day", "off", "o", "x"],
  on_call: ["on-call", "on call", "oncall", "call"],
  vacation: ["vacation", "vacay", "pto", "vac", "v"],
  sick: ["sick day", "sick", "ill"],
  education: ["education", "classes", "class", "edu", "ce"],
  custom: ["custom"],
};

const SEQUENCE_KEY: Record<string, string> = {
  d: "day",
  day: "day",
  days: "day",
  n: "night",
  noc: "night",
  nocs: "night",
  night: "night",
  nights: "night",
  e: "evening",
  eve: "evening",
  eves: "evening",
  evening: "evening",
  evenings: "evening",
  swing: "evening",
  o: "off",
  x: "off",
  off: "off",
  v: "vacation",
  vac: "vacation",
  vacay: "vacation",
  pto: "vacation",
  vacation: "vacation",
  sick: "sick",
  ill: "sick",
  edu: "education",
  ce: "education",
  class: "education",
  education: "education",
  call: "on_call",
  oncall: "on_call",
  custom: "custom",
};

const ASSIGNMENT_ALIASES: { phrase: string; key: string }[] = [
  { phrase: "charge nurse", key: "charge" },
  { phrase: "charge", key: "charge" },
  { phrase: "precepting", key: "preceptor" },
  { phrase: "preceptor", key: "preceptor" },
  { phrase: "precept", key: "preceptor" },
  { phrase: "management", key: "management" },
  { phrase: "manager", key: "management" },
  { phrase: "overtime", key: "overtime" },
  { phrase: "project time", key: "project_time" },
  { phrase: "project", key: "project_time" },
  { phrase: "ot", key: "overtime" },
  { phrase: "other", key: "other" },
];

const FILLERS = new Set([
  "a",
  "an",
  "the",
  "on",
  "for",
  "my",
  "me",
  "i",
  "im",
  "i'm",
  "i'll",
  "ill",
  "am",
  "working",
  "work",
  "works",
  "worked",
  "shift",
  "shifts",
  "schedule",
  "please",
  "of",
  "and",
  "with",
  "to",
  "do",
  "doing",
  "from",
  "starting",
  "start",
  "begins",
  "beginning",
  "put",
  "schedule",
  "sign",
  "up",
  "want",
  "need",
  "gonna",
  "lets",
  "let's",
  "make",
  "set",
  "think",
  "maybe",
  "just",
  "also",
  "should",
  "be",
  "would",
  "could",
  "can",
  "you",
  "your",
  "onto",
  "into",
  "as",
  "well",
  "too",
  "again",
  "really",
  "actually",
  "hey",
  "throw",
  "kinda",
  "kind",
  "probably",
  "going",
  "wanna",
  "have",
  "has",
  "been",
  "get",
  "got",
  "keep",
  "same",
  "both",
  "them",
  "those",
  "these",
  "it",
  "its",
  "we",
  "our",
  "us",
  "thanks",
  "thank",
  "ok",
  "okay",
  "yeah",
  "yes",
  "so",
  "though",
  "although",
  "while",
  "when",
  "during",
  "over",
  "all",
  "coming",
  "upcoming",
  "soon",
  "pretty",
  "very",
  "some",
  "only",
  "still",
  "even",
  "already",
  "about",
]);

const WEEKDAY =
  "sunday|monday|tuesday|wednesday|thursday|friday|saturday|tues|thurs|thur|sun|mon|tue|wed|thu|fri|sat";
const MONTH =
  "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";

const MERIDIAN = String.raw`[ap](?:\.?m\.?)?`;
const TIME_PART = String.raw`(?:(?:[01]?\d|2[0-3]):[0-5]\d\s*(?:${MERIDIAN})?|(?:[01]?\d|2[0-3])\s*(?:${MERIDIAN})|(?:[01]\d|2[0-3])[0-5]\d)`;

const MAX_SPAN_DAYS = 62;

type Alias = { phrase: string; type: ShiftType };

type ClockRange = { start: string | null; end: string | null };

export function parseSchedulePhrase(
  input: string,
  options: ParseScheduleOptions,
): ScheduleParseResult {
  const text = normalize(input);
  if (!text) return { days: [], errors: [] };

  const now = options.now ?? new Date();
  const anchor = startOfMonth(options.anchor);
  const ref = referenceDay(anchor, now);
  const weekStartsOn = options.weekStartsOn ?? 0;
  const aliases = buildAliases(options.shiftTypes);
  const ctx: ClauseContext = {
    shiftTypes: options.shiftTypes,
    aliases,
    anchor,
    ref,
    weekStartsOn,
    sequenceOrigin: options.startDate ? startOfDay(options.startDate) : ref,
  };

  const byDate = new Map<string, ParsedScheduleDay>();
  const errors: ScheduleParseError[] = [];
  let primary: ShiftSample | null = null;

  for (const piece of splitClauses(text, splitPhrases(aliases))) {
    const parsed = parseClause(piece.text, ctx, piece.exception ? null : primary);
    if (parsed.error) {
      errors.push({ text: piece.text, message: parsed.error });
      continue;
    }
    if (!piece.exception && parsed.sample) primary = parsed.sample;
    for (const day of parsed.days) byDate.set(day.date, day);
  }

  const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  return { days, errors };
}

type ClauseContext = {
  shiftTypes: ShiftType[];
  aliases: Alias[];
  anchor: Date;
  ref: Date;
  weekStartsOn: WeekStartsOn;
  sequenceOrigin: Date;
};

type ShiftSample = {
  type: ShiftType;
  clock: ClockRange;
  assignment: string | null;
};

type ClausePiece = { text: string; exception: boolean };

function parseClause(
  clause: string,
  ctx: ClauseContext,
  fallback: ShiftSample | null,
): { days: ParsedScheduleDay[]; error?: string; sample?: ShiftSample } {
  const cleared = stripClearWords(clause);
  if (cleared.found) {
    return parseClearClause(cleared.text, clause, ctx);
  }

  let assignment = extractAssignment(clause);
  let clock = extractTime(assignment.text);
  const sequence = trySequence(clock.text, ctx, assignment.key, clock);
  if (sequence) return sequence;

  const shift = extractShift(clock.text, ctx.aliases);
  let type = shift.type;
  if (!type && clock.start && clock.end) {
    type = inferShiftType(clock.start, clock.end, ctx.shiftTypes);
  }
  const sample: ShiftSample | undefined = type
    ? { type, clock, assignment: assignment.key }
    : undefined;
  if (!type && fallback) {
    type = fallback.type;
    if (!clock.start && !clock.end) clock = { ...fallback.clock, text: clock.text };
    if (!assignment.key) assignment = { key: fallback.assignment, text: assignment.text };
  }
  if (!type) {
    return { days: [], error: `No shift type in "${clause}"` };
  }

  const dates = extractDates(shift.text, ctx);
  if (dates.error) return { days: [], error: dates.error };

  const leftover = leftoverWords(dates.text);
  if (leftover) {
    return { days: [], error: `Couldn't read "${leftover}" in "${clause}"` };
  }
  if (dates.dates.length === 0) {
    return { days: [], error: `No dates in "${clause}"` };
  }

  return {
    days: dates.dates.map((date) => toDay(date, type, clock, assignment.key)),
    sample,
  };
}

function parseClearClause(
  text: string,
  clause: string,
  ctx: ClauseContext,
): { days: ParsedScheduleDay[]; error?: string } {
  const dates = extractDates(text, ctx);
  if (dates.error) return { days: [], error: dates.error };
  const leftover = leftoverWords(dates.text);
  if (leftover) {
    return { days: [], error: `Couldn't read "${leftover}" in "${clause}"` };
  }
  if (dates.dates.length === 0) {
    return { days: [], error: `No dates in "${clause}"` };
  }
  return { days: dates.dates.map(toClearDay) };
}

function stripClearWords(text: string): { text: string; found: boolean } {
  let found = false;
  const next = text.replace(/(?:^|\s)(?:clear|remove|delete|erase|wipe)(?=\s|$)/gi, () => {
    found = true;
    return " ";
  });
  return { text: next.replace(/\s+/g, " ").trim(), found };
}

function trySequence(
  text: string,
  ctx: ClauseContext,
  assignment: string | null,
  clock: ClockRange,
): { days: ParsedScheduleDay[]; error?: string } | null {
  const peeled = peelStart(text, ctx);
  const tokens = sequenceTokens(peeled.rest, ctx.shiftTypes);
  if (!tokens) return null;

  let origin = peeled.start ?? ctx.sequenceOrigin;
  if (peeled.weekOf && peeled.start) {
    origin = startOfWeek(peeled.start, { weekStartsOn: ctx.weekStartsOn });
  }

  const days = tokens.map((type, index) =>
    toDay(addDays(startOfDay(origin), index), type, clock, assignment),
  );
  return { days };
}

function sequenceTokens(rest: string, types: ShiftType[]): ShiftType[] | null {
  const parts = rest.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;

  const tokens: string[] = [];
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (tokenToType(lower, types)) {
      tokens.push(lower);
      continue;
    }
    if (/^[dneovx]{2,}$/i.test(part)) {
      tokens.push(...lower.split(""));
      continue;
    }
    return null;
  }

  const singleLetter = tokens.some((token) => token.length === 1);
  const compact = parts.some((part) => /^[dneovx]{2,}$/i.test(part));
  if (!(singleLetter || compact || tokens.length >= 3)) return null;

  const mapped = tokens.map((token) => tokenToType(token, types));
  if (mapped.some((type) => !type)) return null;
  return mapped.filter((type): type is ShiftType => Boolean(type));
}

function tokenToType(token: string, types: ShiftType[]): ShiftType | null {
  const key = SEQUENCE_KEY[token];
  if (key) return types.find((type) => type.key === key) ?? null;
  if (token.length === 1) return null;
  return (
    types.find(
      (type) => type.key.toLowerCase() === token || type.label.toLowerCase() === token,
    ) ?? null
  );
}

function peelStart(
  text: string,
  ctx: ClauseContext,
): { start: Date | null; rest: string; weekOf: boolean } {
  const lead = /^(for the week of|week of|starting|from)\b\s*/i.exec(text);
  if (!lead) return { start: null, rest: text, weekOf: false };
  const after = text.slice(lead[0].length);
  const hit = firstChrono(after, ctx);
  if (!hit) return { start: null, rest: text, weekOf: false };
  const rest = after.slice(hit.endIndex).replace(/^[\s:;–—-]+/, "").trim();
  return {
    start: hit.date,
    rest,
    weekOf: /week of/i.test(lead[1] ?? ""),
  };
}

function toDay(
  date: Date,
  type: ShiftType,
  clock: ClockRange,
  assignment: string | null,
): ParsedScheduleDay {
  const off = type.is_off;
  const hasClock = Boolean(clock.start || clock.end);
  return {
    date: format(date, "yyyy-MM-dd"),
    action: "set",
    shift_type_id: type.id,
    shift_label: type.label,
    start_time: off ? null : hasClock ? clock.start ?? hhmm(type.default_start) : hhmm(type.default_start),
    end_time: off ? null : hasClock ? clock.end ?? hhmm(type.default_end) : hhmm(type.default_end),
    assignment: off ? null : assignment,
    assignment_label: off ? null : assignmentLabel(assignment),
  };
}

function toClearDay(date: Date): ParsedScheduleDay {
  return {
    date: format(date, "yyyy-MM-dd"),
    action: "clear",
    shift_type_id: "",
    shift_label: "Clear",
    start_time: null,
    end_time: null,
    assignment: null,
    assignment_label: null,
  };
}

function extractDates(
  text: string,
  ctx: ClauseContext,
): { dates: Date[]; text: string; error?: string } {
  let working = text;
  const dates: Date[] = [];
  let tooLong = false;

  const shiftRun = new RegExp(
    `\\b(${COUNT_WORD})\\s+(?:shifts?\\s+)?starting\\s+`,
    "i",
  ).exec(working);
  if (shiftRun?.[1]) {
    const count = countFrom(shiftRun[1]);
    const after = working.slice(shiftRun.index + shiftRun[0].length);
    const hit = count == null ? null : firstChrono(after, ctx);
    if (count != null && count > MAX_SPAN_DAYS) {
      tooLong = true;
    } else if (count != null && hit) {
      const start = startOfDay(hit.date);
      dates.push(...Array.from({ length: count }, (_, index) => addDays(start, index)));
      working = `${working.slice(0, shiftRun.index)} ${after.slice(hit.endIndex)}`;
    }
  }
  if (tooLong) {
    return { dates: [], text, error: `That range in "${text}" is longer than two months` };
  }

  working = working.replace(
    new RegExp(
      `\\b(?:the\\s+|this\\s+)?next\\s+(?:a\\s+)?(${COUNT_WORD})(?:\\s+of)?\\s+(${COUNT_UNIT})\\b`,
      "gi",
    ),
    (full, countWord: string, unit: string) => {
      const count = countFrom(countWord);
      if (count == null) return full;
      const span = countedDates(unit.toLowerCase(), count, ctx);
      if (span === "too-long") {
        tooLong = true;
        return " ";
      }
      dates.push(...span);
      return " ";
    },
  );
  if (tooLong) {
    return { dates: [], text, error: `That range in "${text}" is longer than two months` };
  }

  working = working.replace(/\b(?:the\s+)?one\s+after\b/gi, () => {
    dates.push(...weekendDates(ctx.ref, "next"));
    return " ";
  });
  working = working.replace(
    /\b(?:the\s+)?(?:following\s+weekend|weekend\s+after(?:\s+(?:that|this|it))?)\b/gi,
    () => {
      dates.push(...weekendDates(ctx.ref, "next"));
      return " ";
    },
  );
  working = working.replace(
    /\b(?:(this|next|the|following)\s+)?weekend\b/gi,
    (_full, which: string | undefined) => {
      const word = which?.toLowerCase();
      const kind = word === "next" || word === "following" ? "next" : "this";
      dates.push(...weekendDates(ctx.ref, kind));
      return " ";
    },
  );

  const weekMatch = /\b(this|next)\s+week\b/i.exec(working);
  if (weekMatch) {
    const thisWeek = startOfWeek(ctx.ref, { weekStartsOn: ctx.weekStartsOn });
    const locked =
      weekMatch[1]?.toLowerCase() === "next" ? addWeeks(thisWeek, 1) : thisWeek;
    working = working.replace(/\b(this|next)\s+week\b/i, " ");
    if (hasWeekday(working)) {
      const consumed = consumeWeekdays(working, locked, ctx.weekStartsOn);
      dates.push(...consumed.dates);
      working = consumed.text;
    } else {
      dates.push(...Array.from({ length: 7 }, (_, index) => addDays(locked, index)));
    }
  }

  const slashRange =
    /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:-|through|thru|to)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/gi;
  working = working.replace(slashRange, (full, m1, d1, y1, m2, d2, y2) => {
    const span = monthSpan(
      Number(m1) - 1,
      Number(d1),
      yearFromParts(y1),
      Number(m2) - 1,
      Number(d2),
      yearFromParts(y2),
      ctx,
    );
    if (span === "invalid") return full;
    if (span === "too-long") return full;
    dates.push(...span);
    return " ";
  });

  const slashShort = /\b(\d{1,2})\/(\d{1,2})\s*(?:-|through|thru|to)\s*(\d{1,2})\b/gi;
  working = working.replace(slashShort, (full, month, startDay, endDay) => {
    const monthIndex = Number(month) - 1;
    const year = yearFor(monthIndex, Number(startDay), ctx);
    const span = monthSpan(
      monthIndex,
      Number(startDay),
      year,
      monthIndex,
      Number(endDay),
      year,
      ctx,
    );
    if (span === "invalid" || span === "too-long") return full;
    dates.push(...span);
    return " ";
  });

  working = working.replace(
    new RegExp(
      `\\b(${MONTH})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:through|thru|to)\\s+(?:(?:${MONTH})\\.?)?\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b`,
      "gi",
    ),
    (_full, month: string, startDay: string, endDay: string) =>
      `${month} ${startDay}-${endDay}`,
  );

  working = working.replace(
    new RegExp(
      `\\b(${MONTH})\\.?\\s+(\\d{1,2}(?:st|nd|rd|th)?(?:\\s*,\\s*(?:and\\s+)?\\d{1,2}(?:st|nd|rd|th)?)+)\\b`,
      "gi",
    ),
    (_full, month: string, list: string) => {
      const monthIndex = monthIndexFromName(month);
      if (monthIndex == null) return _full;
      for (const num of list.match(/\d{1,2}/g) ?? []) {
        const day = Number(num);
        const year = yearFor(monthIndex, day, ctx);
        const parsed: Date = new Date(year, monthIndex, day);
        if (parsed.getMonth() !== monthIndex) continue;
        dates.push(parsed);
      }
      return " ";
    },
  );

  const bareRange = new RegExp(
    `(?<!(?:${MONTH})\\.?\\s)(?<![\\d/])\\b(\\d{1,2})\\s*(?:-|through|thru|to)\\s*(\\d{1,2})\\b`,
    "gi",
  );
  working = working.replace(bareRange, (full, startDay: string, endDay: string) => {
    const monthIndex = ctx.anchor.getMonth();
    const year = ctx.anchor.getFullYear();
    const span = monthSpan(
      monthIndex,
      Number(startDay),
      year,
      monthIndex,
      Number(endDay),
      year,
      ctx,
    );
    if (span === "invalid" || span === "too-long") return full;
    dates.push(...span);
    return " ";
  });

  const chronoHits = chrono.parse(working, ctx.ref, { forwardDate: true });
  const accepted = chronoHits.filter((hit) => acceptChrono(hit.text));
  for (const hit of accepted) {
    const start = grounded(hit.start.date(), hit.start.isCertain("month"), ctx.anchor);
    const endRaw = hit.end?.date();
    if (endRaw) {
      const end = grounded(
        endRaw,
        hit.end?.isCertain("month") || hit.start.isCertain("month"),
        ctx.anchor,
      );
      const span = spanDays(start, end);
      if (span === "too-long") {
        return { dates: [], text: working, error: `That range in "${text}" is longer than two months` };
      }
      dates.push(...span);
    } else {
      dates.push(start);
    }
  }
  for (const hit of [...accepted].reverse()) {
    working =
      working.slice(0, hit.index) +
      " ".repeat(hit.text.length) +
      working.slice(hit.index + hit.text.length);
  }

  working = working.replace(
    /(?<![\d/])\b(\d{1,2})(?:st|nd|rd|th)\b/gi,
    (full, num: string) => {
      const day = Number(num);
      const parsed: Date = new Date(ctx.anchor.getFullYear(), ctx.anchor.getMonth(), day);
      if (parsed.getMonth() !== ctx.anchor.getMonth()) return full;
      dates.push(parsed);
      return " ";
    },
  );

  return { dates: uniqueDates(dates), text: working.replace(/\s+/g, " ").trim() };
}

function consumeWeekdays(
  text: string,
  weekStart: Date,
  weekStartsOn: WeekStartsOn,
): { dates: Date[]; text: string } {
  const dates: Date[] = [];
  let working = text;
  const rangeRe = new RegExp(
    `\\b(?:next\\s+|this\\s+)?(${WEEKDAY})\\s*(?:-|through|thru|to)\\s*(?:next\\s+|this\\s+)?(${WEEKDAY})\\b`,
    "gi",
  );
  working = working.replace(rangeRe, (_full, startName: string, endName: string) => {
    const startDow = weekdayIndex(startName);
    const endDow = weekdayIndex(endName);
    if (startDow == null || endDow == null) return _full;
    const start = dateInWeek(weekStart, startDow, weekStartsOn);
    let end = dateInWeek(weekStart, endDow, weekStartsOn);
    if (end < start) end = addDays(end, 7);
    const span = spanDays(start, end);
    if (span !== "too-long") dates.push(...span);
    return " ";
  });

  const oneRe = new RegExp(`\\b(?:next\\s+|this\\s+)?(${WEEKDAY})\\b`, "gi");
  working = working.replace(oneRe, (_full, name: string) => {
    const dow = weekdayIndex(name);
    if (dow == null) return _full;
    dates.push(dateInWeek(weekStart, dow, weekStartsOn));
    return " ";
  });

  return { dates, text: working };
}

const COUNT_WORD =
  "\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|couple";
const COUNT_UNIT =
  "weekends|weeks|weekdays|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays|days";

function countFrom(token: string): number | null {
  if (token.toLowerCase() === "couple") return 2;
  const named: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
  };
  const value = named[token.toLowerCase()] ?? Number(token);
  if (!Number.isInteger(value) || value < 1 || value > 12) return null;
  return value;
}

function countedDates(
  unit: string,
  count: number,
  ctx: ClauseContext,
): Date[] | "too-long" {
  if (unit === "weekends") return nextWeekends(ctx.ref, count);
  if (unit === "weeks") {
    if (count * 7 > MAX_SPAN_DAYS) return "too-long";
    return nextCalendarWeeks(ctx.ref, count, ctx.weekStartsOn);
  }
  if (unit === "weekdays") return nextWeekdays(ctx.ref, count);
  if (unit === "days") {
    if (count > MAX_SPAN_DAYS) return "too-long";
    const start = startOfDay(ctx.ref);
    return Array.from({ length: count }, (_, index) => addDays(start, index));
  }
  const dow = weekdayIndex(unit.replace(/s$/, ""));
  if (dow == null) return [];
  return nextWeekdayOccurrences(ctx.ref, dow, count);
}

function nextWeekends(ref: Date, count: number): Date[] {
  const [saturday] = weekendDates(ref, "this");
  const days: Date[] = [];
  for (let index = 0; index < count; index += 1) {
    const start = addDays(saturday, index * 7);
    days.push(start, addDays(start, 1));
  }
  return days;
}

function nextCalendarWeeks(ref: Date, count: number, weekStartsOn: WeekStartsOn): Date[] {
  const start = addWeeks(startOfWeek(ref, { weekStartsOn }), 1);
  return Array.from({ length: count * 7 }, (_, index) => addDays(start, index));
}

function nextWeekdays(ref: Date, count: number): Date[] {
  const days: Date[] = [];
  let cursor = startOfDay(ref);
  for (let guard = 0; days.length < count && guard < 40; guard += 1) {
    const dow = cursor.getDay();
    if (dow !== 0 && dow !== 6) days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

function nextWeekdayOccurrences(ref: Date, weekday: number, count: number): Date[] {
  const today = startOfDay(ref);
  const delta = (weekday - today.getDay() + 7) % 7;
  let cursor = addDays(today, delta);
  return Array.from({ length: count }, () => {
    const day = cursor;
    cursor = addDays(cursor, 7);
    return day;
  });
}

function weekendDates(ref: Date, which: "this" | "next"): Date[] {
  const day = ref.getDay();
  const today = startOfDay(ref);
  const saturday =
    day === 6 ? today : day === 0 ? addDays(today, -1) : addDays(today, 6 - day);
  const start = which === "next" ? addDays(saturday, 7) : saturday;
  return [start, addDays(start, 1)];
}

function firstChrono(
  text: string,
  ctx: ClauseContext,
): { date: Date; endIndex: number } | null {
  const hits = chrono.parse(text, ctx.ref, { forwardDate: true });
  const hit = hits.find((item) => item.index === 0 && acceptChrono(item.text));
  if (!hit) return null;
  return {
    date: grounded(hit.start.date(), hit.start.isCertain("month"), ctx.anchor),
    endIndex: hit.index + hit.text.length,
  };
}

function acceptChrono(text: string): boolean {
  const source = text.trim().replace(/^on\s+/i, "");
  const pattern = new RegExp(
    `^(?:today|tomorrow|yesterday|tonight|(?:next|this)\\s+(?:${WEEKDAY})|(?:${WEEKDAY})(?:\\s*(?:-|through|thru|to)\\s*(?:${WEEKDAY}))?|(?:${MONTH})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:\\s*-\\s*\\d{1,2}(?:st|nd|rd|th)?)?|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+of\\s+(?:${MONTH})[a-z]*)$`,
    "i",
  );
  return pattern.test(source);
}

function hasWeekday(text: string): boolean {
  return new RegExp(`\\b(?:${WEEKDAY})\\b`, "i").test(text);
}

function weekdayIndex(name: string): number | null {
  const value = name.toLowerCase();
  if (value.startsWith("sun")) return 0;
  if (value.startsWith("mon")) return 1;
  if (value.startsWith("tue")) return 2;
  if (value.startsWith("wed")) return 3;
  if (value.startsWith("thu")) return 4;
  if (value.startsWith("fri")) return 5;
  if (value.startsWith("sat")) return 6;
  return null;
}

function dateInWeek(weekStart: Date, weekday: number, weekStartsOn: WeekStartsOn): Date {
  const offset = (weekday - weekStartsOn + 7) % 7;
  return addDays(startOfDay(weekStart), offset);
}

function monthIndexFromName(name: string): number | null {
  const value = name.toLowerCase().replace(/\./g, "");
  const months = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
  ];
  const index = months.findIndex((month) => month.startsWith(value.slice(0, 3)));
  return index === -1 ? null : index;
}

function yearFor(monthIndex: number, day: number, ctx: ClauseContext): number {
  if (monthIndex === ctx.anchor.getMonth()) return ctx.anchor.getFullYear();
  const sameYear = new Date(ctx.ref.getFullYear(), monthIndex, day);
  if (startOfDay(sameYear) >= startOfDay(ctx.ref)) return ctx.ref.getFullYear();
  return ctx.ref.getFullYear() + 1;
}

function yearFromParts(year: string | undefined): number | null {
  if (!year) return null;
  const value = Number(year);
  if (!Number.isFinite(value)) return null;
  if (value < 100) return 2000 + value;
  return value;
}

function monthSpan(
  startMonth: number,
  startDay: number,
  startYear: number | null,
  endMonth: number,
  endDay: number,
  endYear: number | null,
  ctx: ClauseContext,
): Date[] | "invalid" | "too-long" {
  const year1 = startYear ?? yearFor(startMonth, startDay, ctx);
  let year2 = endYear ?? year1;
  if (startMonth < 0 || startMonth > 11 || endMonth < 0 || endMonth > 11) return "invalid";
  const start = new Date(year1, startMonth, startDay);
  if (start.getMonth() !== startMonth) return "invalid";
  if (
    endYear == null &&
    (endMonth < startMonth || (endMonth === startMonth && endDay < startDay))
  ) {
    year2 = year1 + 1;
  }
  const end = new Date(year2, endMonth, endDay);
  if (end.getMonth() !== endMonth) return "invalid";
  return spanDays(start, end);
}

function spanDays(start: Date, end: Date): Date[] | "too-long" {
  const first = startOfDay(start);
  const last = startOfDay(end);
  if (last < first) return [];
  const days: Date[] = [];
  for (let cursor = first; cursor <= last; cursor = addDays(cursor, 1)) {
    days.push(cursor);
    if (days.length > MAX_SPAN_DAYS) return "too-long";
  }
  return days;
}

function grounded(date: Date, monthCertain: boolean, anchor: Date): Date {
  const month = date.getMonth();
  const day = date.getDate();
  const year =
    monthCertain && month === anchor.getMonth() ? anchor.getFullYear() : date.getFullYear();
  return new Date(year, month, day);
}

function uniqueDates(dates: Date[]): Date[] {
  const seen = new Set<string>();
  const out: Date[] = [];
  for (const date of dates) {
    const key = format(date, "yyyy-MM-dd");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(date);
  }
  return out;
}

function referenceDay(anchor: Date, now: Date): Date {
  const start = startOfMonth(anchor);
  const end = endOfMonth(anchor);
  const today = startOfDay(now);
  if (today >= start && today <= end) return today;
  return start;
}

function buildAliases(types: ShiftType[]): Alias[] {
  const aliases: Alias[] = [];
  for (const type of types) {
    const phrases = new Set<string>();
    phrases.add(type.label.toLowerCase());
    phrases.add(type.key.toLowerCase().replace(/_/g, " "));
    for (const extra of EXTRA_BY_KEY[type.key] ?? []) phrases.add(extra);
    for (const phrase of phrases) {
      if (!phrase.trim()) continue;
      aliases.push({ phrase, type });
    }
  }
  aliases.sort(
    (a, b) =>
      b.phrase.length - a.phrase.length ||
      Number(a.type.is_system) - Number(b.type.is_system),
  );
  return aliases;
}

function splitPhrases(aliases: Alias[]): string[] {
  const phrases = new Set<string>(aliases.map((alias) => alias.phrase));
  for (const { phrase } of ASSIGNMENT_ALIASES) phrases.add(phrase);
  for (const phrase of ["clear", "remove", "delete", "erase", "wipe"]) phrases.add(phrase);
  return [...phrases].sort((a, b) => b.length - a.length);
}

function splitClauses(input: string, phrases: string[]): ClausePiece[] {
  const chunks: ClausePiece[] = [];
  for (const line of input.split(/\n+|;\s*|\s+then\s+/i)) {
    const bits = line.split(/\s+(but|except|and also)\s+/i);
    let exception = false;
    for (let index = 0; index < bits.length; index += 1) {
      const bit = bits[index] ?? "";
      if (index % 2 === 1) {
        exception = bit.toLowerCase() !== "and also";
        continue;
      }
      chunks.push(...splitAndClauses(bit, phrases, exception));
    }
  }
  return chunks;
}

function splitAndClauses(line: string, phrases: string[], exception: boolean): ClausePiece[] {
  const parts = line.split(/\s+and\s+/i);
  const chunks: ClausePiece[] = [];
  let current = parts[0] ?? "";
  for (let index = 1; index < parts.length; index += 1) {
    const part = parts[index] ?? "";
    if (startsShiftClause(part, phrases)) {
      chunks.push(...splitCommaClauses(current, phrases, exception));
      current = part;
    } else {
      current = `${current} and ${part}`;
    }
  }
  chunks.push(...splitCommaClauses(current, phrases, exception));
  return chunks;
}

function startsShiftClause(text: string, phrases: string[]): boolean {
  const head = text
    .replace(/^(?:a|an|the|another)\s+/i, "")
    .replace(new RegExp(`^(?:${COUNT_WORD})\\s+`, "i"), "");
  const lower = head.toLowerCase();
  return phrases.some((phrase) => lower === phrase || lower.startsWith(`${phrase} `));
}

function tidyClause(text: string): string {
  return text.trim().replace(/[,.!?;:]+$/g, "").replace(/\s+/g, " ").trim();
}

function splitCommaClauses(line: string, phrases: string[], exception: boolean): ClausePiece[] {
  const chunks: ClausePiece[] = [];
  const parts = line.split(/\s*,\s*/);
  let current = parts[0] ?? "";
  for (let index = 1; index < parts.length; index += 1) {
    const part = parts[index] ?? "";
    if (!part.trim()) continue;
    const head = part.replace(/^and\s+/i, "");
    if (phrases.some((phrase) => head.toLowerCase() === phrase || head.toLowerCase().startsWith(`${phrase} `))) {
      const text = tidyClause(current);
      if (text) chunks.push({ text, exception });
      current = head;
    } else {
      current = `${current}, ${part}`;
    }
  }
  const text = tidyClause(current);
  if (text) chunks.push({ text, exception });
  return chunks;
}

function extractAssignment(text: string): { key: string | null; text: string } {
  const lower = text.toLowerCase();
  let best: { index: number; phrase: string; key: string } | null = null;
  for (const { phrase, key } of ASSIGNMENT_ALIASES) {
    const re = new RegExp(`(?:^|\\s)${escapeReg(phrase)}(?=\\s|$)`, "ig");
    for (const match of lower.matchAll(re)) {
      const leading = /^\s/.test(match[0] ?? "") ? 1 : 0;
      const index = (match.index ?? 0) + leading;
      if (phrase === "other" && /every\s+$/i.test(lower.slice(0, index))) continue;
      if (!best || phrase.length > best.phrase.length) {
        best = { index, phrase, key };
      }
    }
  }
  if (!best) return { key: null, text };
  const next = `${text.slice(0, best.index)} ${text.slice(best.index + best.phrase.length)}`;
  return { key: best.key, text: next.replace(/\s+/g, " ").trim() };
}

function extractShift(text: string, aliases: Alias[]): { type: ShiftType | null; text: string } {
  const lower = text.toLowerCase();
  let best: { index: number; phrase: string; type: ShiftType } | null = null;
  for (const alias of aliases) {
    const re = new RegExp(`(?:^|\\s)${escapeReg(alias.phrase)}(?=\\s|$)`, "i");
    const match = re.exec(lower);
    if (!match) continue;
    const leading = /^\s/.test(match[0]) ? 1 : 0;
    const index = match.index + leading;
    if (
      !best ||
      alias.phrase.length > best.phrase.length ||
      (alias.phrase.length === best.phrase.length && index < best.index)
    ) {
      best = { index, phrase: alias.phrase, type: alias.type };
    }
  }
  if (!best) return { type: null, text };
  const next = `${text.slice(0, best.index)} ${text.slice(best.index + best.phrase.length)}`;
  return { type: best.type, text: next.replace(/\s+/g, " ").trim() };
}

function extractTime(text: string): ClockRange & { text: string } {
  const re = new RegExp(`\\b(${TIME_PART})\\s*(?:-|to|until)\\s*(${TIME_PART})\\b`, "i");
  const match = re.exec(text);
  if (!match?.[1] || !match[2]) return { start: null, end: null, text };
  const start = parseClock(match[1]);
  const end = parseClock(match[2]);
  if (!start || !end) return { start: null, end: null, text };
  const next = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
  return { start, end, text: next.replace(/\s+/g, " ").trim() };
}

function inferShiftType(start: string, end: string, types: ShiftType[]): ShiftType | null {
  const startMin = toMinutes(start);
  const endMin = toMinutes(end);
  let best: { type: ShiftType; score: number } | null = null;
  for (const type of types) {
    if (type.is_off || type.key === "custom") continue;
    const defaultStart = hhmm(type.default_start);
    const defaultEnd = hhmm(type.default_end);
    if (!defaultStart || !defaultEnd) continue;
    const score =
      clockDiff(startMin, toMinutes(defaultStart)) + clockDiff(endMin, toMinutes(defaultEnd));
    if (!best || score < best.score) best = { type, score };
  }
  if (best && best.score <= 180) return best.type;
  return types.find((type) => type.key === "custom") ?? best?.type ?? null;
}

function parseClock(raw: string): string | null {
  const source = raw.trim().toLowerCase().replace(/\./g, "").replace(/\s+/g, "");
  const colon = source.match(/^(\d{1,2}):(\d{2})([ap]m?)?$/);
  if (colon) {
    let hour = Number(colon[1]);
    const minute = Number(colon[2]);
    if (minute > 59 || hour > 23) return null;
    if (colon[3]) {
      if (hour < 1 || hour > 12) return null;
      hour = to24(hour, colon[3][0] ?? "a");
    }
    return formatClock(hour, minute);
  }
  const ampm = source.match(/^(\d{1,2})([ap]m?)$/);
  if (ampm) {
    const hour = Number(ampm[1]);
    if (hour < 1 || hour > 12) return null;
    return formatClock(to24(hour, ampm[2]?.[0] ?? "a"), 0);
  }
  const military = source.match(/^(\d{2})(\d{2})$/);
  if (military) {
    const hour = Number(military[1]);
    const minute = Number(military[2]);
    if (hour > 23 || minute > 59) return null;
    return formatClock(hour, minute);
  }
  return null;
}

function to24(hour: number, meridian: string): number {
  if (meridian === "a") return hour === 12 ? 0 : hour;
  return hour === 12 ? 12 : hour + 12;
}

function formatClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function toMinutes(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function clockDiff(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 1440 - diff);
}

function hhmm(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})/.exec(value);
  return match ? `${match[1]}:${match[2]}` : null;
}

function leftoverWords(text: string): string {
  return text
    .replace(/['’]/g, "")
    .replace(/[.,!?;:"]/g, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word && !FILLERS.has(word.toLowerCase()))
    .join(" ");
}

function normalize(input: string): string {
  return input
    .replace(/[’‘]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeReg(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
