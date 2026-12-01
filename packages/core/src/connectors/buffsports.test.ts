import { describe, expect, test } from "bun:test";
import path from "path";
import { parseBuffsportsEventListFromHtml, slugFromPath } from "./buffsports.js";

const FIXTURES = path.join(import.meta.dir, "../__fixtures__");

describe("buffsports parser", () => {
  test("slugFromPath strips leading slash", () => {
    expect(slugFromPath("/soccer/live-a-vs-b")).toBe("soccer/live-a-vs-b");
  });

  test("parseBuffsportsEventListFromHtml extracts soccer matches", async () => {
    const html = await Bun.file(path.join(FIXTURES, "buffsports-soccer-list.html")).text();
    const events = parseBuffsportsEventListFromHtml(html);

    expect(events.length).toBeGreaterThan(5);
    const arsenal = events.find((e) => e.nativeId.includes("arsenal-vs-burnley"));
    expect(arsenal).toBeDefined();
    expect(arsenal!.name).toContain("Arsenal");
    expect(arsenal!.date).toBe("2026-05-18");
    expect(arsenal!.time).toBe("20:00");
    expect(arsenal!.isLive).toBe(true);
  });

  test("reads <time content> markup with an explicit offset", () => {
    const html = `<a class="card text-primary" href="/soccer/live-gaziantep-vs-aliaga" title="Gaziantep FK v. Aliaga">
      <span class="bufficons sport-default"></span>
      <time class="me-2" content="2026-12-01T12:30+00:00">12:30</time> Gaziantep FK v. Aliaga</a>`;
    const [e] = parseBuffsportsEventListFromHtml(html);
    expect(e.date).toBe("2026-12-01");
    expect(e.time).toBe("12:30");
    expect(e.startsAt).toBe("2026-12-01T12:30:00.000Z");
  });

  test("zone-less legacy timestamps do not produce startsAt", async () => {
    const html = await Bun.file(path.join(FIXTURES, "buffsports-soccer-list.html")).text();
    expect(parseBuffsportsEventListFromHtml(html).every((e) => e.startsAt === null)).toBe(true);
  });
});

if (process.env.SKIP_BUFFSPORTS_INTEGRATION !== "1") {
  describe("buffsports integration", () => {
    test("listEvents returns soccer matches from live site", async () => {
      const { buffsportsConnector } = await import("./buffsports.js");
      const events = await buffsportsConnector.listEvents();
      expect(events.length).toBeGreaterThan(0);
      expect(events[0].id).toMatch(/^buffsports:/);
    }, 30_000);
  });
}
