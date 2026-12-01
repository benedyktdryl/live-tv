import { describe, expect, test } from "bun:test";
import { parseLooseDate, parseUtcOffset, wallClockToUtc, zoneOffsetMinutes } from "./time.js";

describe("parseUtcOffset", () => {
  test.each([
    ["UTC +1", 60],
    ["UTC-05:30", -330],
    ["GMT+2", 120],
    ["UTC", 0],
    ["UTC +10", 600],
  ])("%s → %d", (label, minutes) => {
    expect(parseUtcOffset(label)).toBe(minutes);
  });

  test("no offset", () => {
    expect(parseUtcOffset("Central European")).toBeNull();
  });
});

describe("zoneOffsetMinutes", () => {
  test("London follows GMT/BST", () => {
    expect(zoneOffsetMinutes("Europe/London", new Date("2026-12-01T12:00:00Z"))).toBe(0);
    expect(zoneOffsetMinutes("Europe/London", new Date("2026-07-01T12:00:00Z"))).toBe(60);
  });
});

describe("wallClockToUtc", () => {
  test("fixed offset", () => {
    expect(wallClockToUtc("2026-12-01", "13:30", 60)).toBe("2026-12-01T12:30:00.000Z");
    expect(wallClockToUtc("2026-12-01", "9:10", 60)).toBe("2026-12-01T08:10:00.000Z");
  });

  test("IANA zone, winter and summer", () => {
    expect(wallClockToUtc("2026-12-01", "12:30", "Europe/London")).toBe("2026-12-01T12:30:00.000Z");
    expect(wallClockToUtc("2026-07-01", "12:30", "Europe/London")).toBe("2026-07-01T11:30:00.000Z");
  });

  test("crosses midnight", () => {
    expect(wallClockToUtc("2026-12-01", "00:30", 60)).toBe("2026-11-30T23:30:00.000Z");
  });

  test("missing parts", () => {
    expect(wallClockToUtc("", "12:00", 0)).toBeNull();
    expect(wallClockToUtc("2026-12-01", "", 0)).toBeNull();
    expect(wallClockToUtc("2026-12-01", "25:00", 0)).toBeNull();
  });
});

describe("parseLooseDate", () => {
  test.each([
    ["Tuesday 01st Dec 2026 - Schedule Time UK GMT", "2026-12-01"],
    ["Tuesday 28th April 2026 - Schedule Time UK GMT", "2026-04-28"],
    ["3 March 2027", "2027-03-03"],
    ["2026-12-01", "2026-12-01"],
    ["no date here", ""],
  ])("%s", (text, expected) => {
    expect(parseLooseDate(text)).toBe(expected);
  });
});
