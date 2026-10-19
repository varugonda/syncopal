import assert from "node:assert/strict";
import { parseSchedulePhrase } from "./parse-schedule-phrase";
import type { ShiftType } from "./types";

const now = new Date(2026, 9, 9, 15, 0, 0);
const october = new Date(2026, 9, 1);

function type(
  key: string,
  label: string,
  isOff: boolean,
  start: string | null,
  end: string | null,
): ShiftType {
  return {
    id: key,
    user_id: null,
    key,
    label,
    is_off: isOff,
    default_start: start,
    default_end: end,
    color: "#000",
    is_system: true,
  };
}

const shiftTypes: ShiftType[] = [
  type("day", "Day", false, "07:00", "19:00"),
  type("evening", "Evening", false, "15:00", "23:00"),
  type("night", "Night", false, "19:00", "07:00"),
  type("off", "Off", true, null, null),
  type("on_call", "On-call", false, "07:00", "07:00"),
  type("vacation", "Vacation", true, null, null),
  type("sick", "Sick", true, null, null),
  type("education", "Education/CE", false, "08:00", "16:00"),
  type("custom", "Custom", false, "07:00", "19:00"),
];

function parse(
  input: string,
  extra?: { startDate?: Date; anchor?: Date; weekStartsOn?: 0 | 1; now?: Date },
) {
  return parseSchedulePhrase(input, {
    shiftTypes,
    anchor: extra?.anchor ?? october,
    startDate: extra?.startDate,
    weekStartsOn: extra?.weekStartsOn,
    now: extra?.now ?? now,
  });
}

function daysOf(input: string, extra?: Parameters<typeof parse>[1]) {
  const result = parse(input, extra);
  assert.deepEqual(result.errors, [], input);
  return result.days.map((day) => ({
    date: day.date,
    type: day.shift_type_id,
    start: day.start_time,
    end: day.end_time,
    assignment: day.assignment,
  }));
}

const nights = daysOf("nights Mon Wed Fri");
assert.deepEqual(
  nights.map((day) => day.date),
  ["2026-10-09", "2026-10-12", "2026-10-14"],
);
assert.ok(nights.every((day) => day.type === "night" && day.start === "19:00" && day.end === "07:00"));

const nextWeek = daysOf("7a-7p next week Mon through Wed");
assert.deepEqual(
  nextWeek.map((day) => `${day.date} ${day.type} ${day.start}-${day.end}`),
  [
    "2026-10-12 day 07:00-19:00",
    "2026-10-13 day 07:00-19:00",
    "2026-10-14 day 07:00-19:00",
  ],
);

assert.deepEqual(
  daysOf("7a-7p next week Mon through Wed", { weekStartsOn: 1 }).map((day) => day.date),
  ["2026-10-12", "2026-10-13", "2026-10-14"],
);

const weekend = daysOf("off this weekend");
assert.deepEqual(
  weekend.map((day) => `${day.date} ${day.type} ${day.start}`),
  ["2026-10-10 off null", "2026-10-11 off null"],
);

const vacation = daysOf("vacation March 10-14");
assert.deepEqual(
  vacation.map((day) => day.date),
  ["2027-03-10", "2027-03-11", "2027-03-12", "2027-03-13", "2027-03-14"],
);
assert.ok(vacation.every((day) => day.type === "vacation" && day.start === null));

assert.deepEqual(
  daysOf("vacation March 10 through 14").map((day) => day.date),
  ["2027-03-10", "2027-03-11", "2027-03-12", "2027-03-13", "2027-03-14"],
);

const charge = daysOf("charge days Tue and Thu");
assert.deepEqual(
  charge.map((day) => `${day.date} ${day.type} ${day.assignment} ${day.start}-${day.end}`),
  ["2026-10-13 day charge 07:00-19:00", "2026-10-15 day charge 07:00-19:00"],
);

const block = daysOf("D D N N off", { startDate: new Date(2026, 9, 12) });
assert.deepEqual(
  block.map((day) => `${day.date} ${day.type}`),
  ["2026-10-12 day", "2026-10-13 day", "2026-10-14 night", "2026-10-15 night", "2026-10-16 off"],
);

const replaced = daysOf("days Mon, nights Mon");
assert.deepEqual(replaced, [
  {
    date: "2026-10-12",
    type: "night",
    start: "19:00",
    end: "07:00",
    assignment: null,
  },
]);

const mixed = parse("nights Mon, off blue");
assert.deepEqual(
  mixed.days.map((day) => day.date),
  ["2026-10-12"],
);
assert.equal(mixed.errors.length, 1);

const unread = parse("nights blue moon");
assert.deepEqual(unread.days, []);
assert.equal(unread.errors.length, 1);

assert.deepEqual(parse("").days, []);
assert.deepEqual(parse("   ").errors, []);

const combined = daysOf("nights Mon Wed Fri, off this weekend");
assert.deepEqual(
  combined.map((day) => `${day.date} ${day.type}`),
  [
    "2026-10-09 night",
    "2026-10-10 off",
    "2026-10-11 off",
    "2026-10-12 night",
    "2026-10-14 night",
  ],
);

assert.equal(daysOf("7p-7a Fri")[0]?.type, "night");
assert.equal(daysOf("sick tomorrow")[0]?.date, "2026-10-10");
assert.equal(daysOf("on call Saturday")[0]?.type, "on_call");
assert.equal(daysOf("education 8a-4p tomorrow")[0]?.start, "08:00");
assert.equal(daysOf("off the 12th")[0]?.date, "2026-10-12");
assert.equal(daysOf("day off Tuesday")[0]?.type, "off");
assert.equal(daysOf("I'm working nights Friday")[0]?.type, "night");
assert.equal(daysOf("0700-1900 Monday")[0]?.start, "07:00");

const float = type("float", "Float", false, "11:00", "23:00");
float.is_system = false;
const custom = parseSchedulePhrase("float Thu", {
  shiftTypes: [...shiftTypes, float],
  anchor: october,
  now,
});
assert.deepEqual(custom.errors, []);
assert.equal(custom.days[0]?.shift_type_id, "float");
assert.equal(custom.days[0]?.date, "2026-10-15");

const marchView = daysOf("vacation March 10-14", {
  anchor: new Date(2027, 2, 1),
  now,
});
assert.equal(marchView[0]?.date, "2027-03-10");
assert.equal(marchView.at(-1)?.date, "2027-03-14");

const cleared = parse("clear Monday");
assert.deepEqual(cleared.errors, []);
assert.deepEqual(
  cleared.days.map((day) => `${day.date} ${day.action}`),
  ["2026-10-12 clear"],
);

assert.deepEqual(
  parse("clear this weekend").days.map((day) => day.date),
  ["2026-10-10", "2026-10-11"],
);
assert.equal(parse("clear next week").days.length, 7);
assert.equal(parse("delete my shift on Tuesday").days[0]?.date, "2026-10-13");
assert.equal(parse("remove me from Friday").days[0]?.action, "clear");

const clearWins = parse("nights Mon, clear Mon");
assert.equal(clearWins.days.length, 1);
assert.equal(clearWins.days[0]?.action, "clear");

const setWins = parse("clear Mon, nights Mon");
assert.equal(setWins.days[0]?.action, "set");
assert.equal(setWins.days[0]?.shift_type_id, "night");

assert.equal(daysOf("off Monday")[0]?.type, "off");
assert.equal(parse("clear").errors.length, 1);
assert.equal(parse("clear blue Monday").days.length, 0);

const twoWeekends = daysOf("put me on night shift for the next two weekends");
assert.deepEqual(
  twoWeekends.map((day) => `${day.date} ${day.type} ${day.start}-${day.end}`),
  [
    "2026-10-10 night 19:00-07:00",
    "2026-10-11 night 19:00-07:00",
    "2026-10-17 night 19:00-07:00",
    "2026-10-18 night 19:00-07:00",
  ],
);

assert.deepEqual(
  daysOf("schedule me for days the next three Mondays").map((day) => day.date),
  ["2026-10-12", "2026-10-19", "2026-10-26"],
);

assert.deepEqual(
  daysOf("put me on nights next 4 days").map((day) => `${day.date} ${day.type}`),
  ["2026-10-09 night", "2026-10-10 night", "2026-10-11 night", "2026-10-12 night"],
);

assert.deepEqual(
  daysOf("2 night shifts starting today and a day shift next monday").map(
    (day) => `${day.date} ${day.type}`,
  ),
  ["2026-10-09 night", "2026-10-10 night", "2026-10-12 day"],
);

assert.equal(daysOf("off the next two weeks").length, 14);
assert.equal(daysOf("off the next two weeks")[0]?.date, "2026-10-11");

const casual = parse(
  "I think I want nights this weekend but sunday should be off, and also the following weekend",
);
assert.deepEqual(casual.errors, []);
assert.deepEqual(
  casual.days.map((day) => `${day.date} ${day.action} ${day.shift_type_id}`),
  [
    "2026-10-10 set night",
    "2026-10-11 set off",
    "2026-10-17 set night",
    "2026-10-18 set night",
  ],
);

const clearWeekends = parse("clear the next two weekends");
assert.deepEqual(clearWeekends.errors, []);
assert.equal(clearWeekends.days.length, 4);
assert.ok(clearWeekends.days.every((day) => day.action === "clear"));

const weekOf = daysOf("week of March 10: D N off", { weekStartsOn: 0 });
assert.equal(weekOf[0]?.date, "2027-03-07");
assert.deepEqual(
  weekOf.map((day) => day.type),
  ["day", "night", "off"],
);

console.log("parse-schedule-phrase: ok");
