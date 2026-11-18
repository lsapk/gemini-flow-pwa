import test from "node:test";
import assert from "node:assert/strict";
import {
  calendarDateTime,
  parisCalendarDay,
  parisCalendarWeek,
  shiftCalendarDay,
} from "../src/lib/calendar-form.ts";

test("calendar forms use Paris time and preserve unchanged instants at the autumn transition", () => {
  assert.equal(
    calendarDateTime("2026-11-04T13:30"),
    "2026-11-04T12:30:00.000Z",
  );
  assert.equal(
    calendarDateTime("2026-10-25T02:30", "2026-10-25T02:30:00+01:00"),
    "2026-10-25T02:30:00+01:00",
  );
  assert.throws(() => calendarDateTime("2026-03-29T02:30"));
  assert.throws(() => calendarDateTime("2026-10-25T02:30"));
  assert.throws(() => calendarDateTime("2026-02-30T13:30"));
  assert.throws(() => calendarDateTime("2026-11-04"));
});
test("the Paris week covers Sunday evening across daylight saving changes", () => {
  assert.deepEqual(parisCalendarWeek("2026-03-29"), {
    first: "2026-03-23",
    next: "2026-03-30",
    start: "2026-03-22T23:00:00.000Z",
    end: "2026-03-29T22:00:00.000Z",
  });
  assert.equal(parisCalendarDay("2026-03-29T22:00:00Z"), "2026-03-30");
  assert.equal(parisCalendarDay("2026-03-29"), "2026-03-29");
});
test("all-day editor includes its last selected day across month and leap-year boundaries", () => {
  assert.equal(shiftCalendarDay("2028-02-29", 1), "2028-03-01");
  assert.equal(shiftCalendarDay("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftCalendarDay("2027-01-01", -1), "2026-12-31");
  assert.throws(() => shiftCalendarDay("2026-02-29", 1));
});
