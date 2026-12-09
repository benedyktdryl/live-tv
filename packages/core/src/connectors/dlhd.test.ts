import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import path from "path";
import { parseDlhdScheduleFromHtml, dlhdEventNativeId, isDlhdLive } from "./dlhd.js";
import { languageFromChannel } from "../language.js";

const FIXTURES = path.join(import.meta.dir, "../__fixtures__");

describe("dlhd parser", () => {
  test("dlhdEventNativeId is stable", () => {
    const id = dlhdEventNativeId("Team A vs Team B", "18:00");
    expect(id).toBe("1800-team-a-vs-team-b");
  });

  test("parseDlhdScheduleFromHtml extracts scheduled events with channels", async () => {
    const html = await Bun.file(path.join(FIXTURES, "dlhd-schedule.html")).text();
    const events = parseDlhdScheduleFromHtml(html);

    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      expect(e.nativeId.length).toBeGreaterThan(0);
      expect(e.channels.length).toBeGreaterThan(0);
      expect(e.name.length).toBeGreaterThan(0);
    }
  });

  test("reads day titles and converts UK schedule time to UTC", async () => {
    const html = await Bun.file(path.join(FIXTURES, "dlhd-schedule.html")).text();
    const events = parseDlhdScheduleFromHtml(html);
    const dates = new Set(events.map((e) => e.date));
    expect(dates.has("2026-05-18")).toBe(true);
    const e = events.find((x) => x.date === "2026-05-18" && x.time === "18:00");
    if (e) expect(e.startsAt).toBe("2026-05-18T17:00:00.000Z"); // BST = UTC+1
    for (const ev of events) {
      if (/^\d{1,2}:\d{2}$/.test(ev.time)) expect(ev.startsAt).not.toBeNull();
    }
  });

  test("isDlhdLive covers kick-off to ~2h after", () => {
    const start = "2026-12-01T12:00:00.000Z";
    const at = (iso: string) => Date.parse(iso);
    expect(isDlhdLive(start, at("2026-12-01T11:59:00Z"))).toBe(false);
    expect(isDlhdLive(start, at("2026-12-01T13:00:00Z"))).toBe(true);
    expect(isDlhdLive(start, at("2026-12-01T15:00:00Z"))).toBe(false);
    expect(isDlhdLive(null)).toBe(false);
  });
});

if (process.env.SKIP_DLHD_INTEGRATION !== "1") {
  describe("dlhd integration", () => {
    test("listEvents returns schedule from live site", async () => {
      const { dlhdConnector } = await import("./dlhd.js");
      const events = await dlhdConnector.listEvents();
      expect(events.length).toBeGreaterThan(0);
      expect(events[0].id).toMatch(/^dlhd:/);
      expect(events[0].name.length).toBeGreaterThan(0);
    }, 30_000);
  });
}

describe("dlhd stream language", () => {
  test("most named channels carry a language", () => {
    const html = readFileSync(path.join(FIXTURES, "dlhd-schedule.html"), "utf8");
    const channels = parseDlhdScheduleFromHtml(html)
      .flatMap((e) => e.channels)
      .filter((c) => !/extra stream|backup stream|not listed/i.test(c.name));
    const known = channels.filter((c) => languageFromChannel(c.name) !== null);
    expect(known.length / channels.length).toBeGreaterThan(0.7);
  });
});
