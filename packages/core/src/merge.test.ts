import { describe, expect, test } from "bun:test";
import { isStale, normalizeEvents } from "./aggregator.js";
import { mergeEvents, sameMatch, splitTeams, teamsMatch } from "./merge.js";
import type { LiveEvent } from "./types.js";

const ORDER = ["livetv", "buffsports", "dlhd"];

function ev(source: string, name: string, startsAt: string | null, extra: Partial<LiveEvent> = {}) {
  return {
    id: `${source}:${name}`,
    source,
    name,
    slug: name,
    sport: "Soccer",
    time: "",
    date: "",
    startsAt,
    score: null,
    isLive: false,
    url: "",
    posterUrl: null,
    ...extra,
  } satisfies LiveEvent;
}

describe("splitTeams", () => {
  test.each([
    ["Australia U-17 –  Senegal U-17", ["Australia U-17", "Senegal U-17"]],
    ["⚽ Turkish Cup : Gaziantep FK 🇹🇷 vs Aliağa 🇹🇷", ["Gaziantep FK 🇹🇷", "Aliağa 🇹🇷"]],
    ["Beijing Guoan v. Ratchaburi", ["Beijing Guoan", "Ratchaburi"]],
    ["Al-Tai – Al-Jabalain", ["Al-Tai", "Al-Jabalain"]],
  ])("%s", (name, expected) => {
    expect(splitTeams(name)).toEqual(expected as [string, string]);
  });

  test("non-match titles", () => {
    expect(splitTeams("Sky Sports News | SSN Breaking Sports News")).toBeNull();
    expect(splitTeams("WTT Feeder Gdansk 2025")).toBeNull();
  });
});

describe("teamsMatch", () => {
  test.each([
    ["Buriram Utd", "Buriram United", true],
    ["Kyoto Sanga", "Kyoto", true],
    ["Gaziantep FK 🇹🇷", "Gaziantep", true],
    ["Aliağa", "Aliaga", true],
    ["Australia U-17", "Australia U17", true],
    ["Manchester City", "Manchester United", false],
    ["Senegal U-17", "Senegal", false],
  ])("%s ~ %s → %s", (a, b, expected) => {
    expect(teamsMatch(a, b)).toBe(expected);
  });
});

describe("mergeEvents", () => {
  const t = "2026-12-01T12:30:00.000Z";
  const events = [
    ev("dlhd", "⚽ Turkish Cup : Gaziantep FK 🇹🇷 vs Aliağa 🇹🇷", t),
    ev("buffsports", "Gaziantep FK v. Aliaga", t, { isLive: true }),
    ev("livetv", "Gaziantep – Aliaga", "2026-12-01T12:35:00.000Z"),
    ev("livetv", "Other – Match", t),
  ];

  test("merges the same match into the highest-priority source", () => {
    const merged = mergeEvents(events, ORDER);
    expect(merged).toHaveLength(2);
    const main = merged.find((e) => e.source === "livetv" && e.name.startsWith("Gaziantep"))!;
    expect(main.alsoOn).toEqual([
      "buffsports:Gaziantep FK v. Aliaga",
      "dlhd:⚽ Turkish Cup : Gaziantep FK 🇹🇷 vs Aliağa 🇹🇷",
    ]);
    expect(main.isLive).toBe(true);
  });

  test("does not merge when start times are far apart", () => {
    const far = [
      ev("livetv", "Gaziantep – Aliaga", t),
      ev("dlhd", "Gaziantep vs Aliaga", "2026-12-01T15:30:00.000Z"),
    ];
    expect(mergeEvents(far, ORDER)).toHaveLength(2);
  });

  test("never merges two events from the same source or without start time", () => {
    expect(sameMatch(ev("livetv", "A – B", t), { ...ev("livetv", "A – B", t), id: "x" })).toBe(
      false,
    );
    expect(sameMatch(ev("livetv", "A – B", null), ev("dlhd", "A vs B", null))).toBe(false);
  });
});

describe("normalizeEvents", () => {
  test("drops stale non-live events, keeps live ones", () => {
    const old = "2020-01-01T00:00:00.000Z";
    expect(isStale(ev("dlhd", "x", old))).toBe(true);
    expect(isStale(ev("dlhd", "x", old, { isLive: true }))).toBe(false);
    expect(isStale(ev("dlhd", "x", null))).toBe(false);
    expect(normalizeEvents([ev("dlhd", "A vs B", old)], ORDER)).toHaveLength(0);
  });

  test("derives local date and time from startsAt", () => {
    const iso = new Date(Date.now() + 3_600_000).toISOString();
    const [e] = normalizeEvents([ev("dlhd", "A vs B", iso)], ORDER);
    const d = new Date(iso);
    expect(e.time).toBe(
      `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
    );
  });
});
