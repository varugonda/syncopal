import assert from "node:assert/strict";
import {
  calendarRowPitch,
  expandCalendarRowCenters,
} from "./parse-calendar";

// Emily S, Feb 2027: week 3 has no chips, so the gap before Feb 24 is ~2 weeks.
const emilyRows = [1056, 1254, 1644, 1838, 2034];
assert.equal(Math.round(calendarRowPitch(emilyRows)), 196);
assert.deepEqual(
  expandCalendarRowCenters(emilyRows).map((y) => Math.round(y)),
  [1056, 1254, 1449, 1644, 1838, 2034],
);

const consecutive = [100, 200, 300, 400];
assert.deepEqual(expandCalendarRowCenters(consecutive), consecutive);
