import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { parseStreamLinksFromHtml } from "./livetv.js";

const fixture = (name: string) =>
  readFileSync(join(import.meta.dir, "../__fixtures__", name), "utf8");

describe("livetv stream language and rating", () => {
  test("flag title gives the language, rate cell the rating", () => {
    const streams = parseStreamLinksFromHtml(fixture("event-with-flags.html"));
    expect(streams.length).toBe(7);
    expect(streams.every((s) => s.language === "en")).toBe(true);
    expect(streams.every((s) => s.rating === 95)).toBe(true);
    const ace = streams.filter((s) => s.type === "acestream");
    expect(ace.length).toBe(2);
    expect(ace[0].bitrate).toBe("8000kbps");
  });

  test("flags without a title stay unknown", () => {
    const streams = parseStreamLinksFromHtml(fixture("event-with-streams.html"));
    expect(streams.length).toBeGreaterThan(0);
    expect(streams.every((s) => s.language === null)).toBe(true);
    expect(streams[0].rating).toBe(95);
  });
});
