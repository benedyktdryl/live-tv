import { describe, expect, test } from "bun:test";
import type { LiveEvent } from "@live-tv/core";
import {
  CATALOG_PAGE_SIZE,
  FAVORITES_GENRE,
  filterCatalog,
  genreOptions,
  toMeta,
} from "./catalog.js";

function event(overrides: Partial<LiveEvent>): LiveEvent {
  return {
    id: "livetv:1",
    source: "livetv",
    name: "Team A – Team B",
    slug: "1",
    sport: "England. Premier League",
    time: "20:00",
    date: "2026-12-01",
    score: null,
    isLive: false,
    url: "https://example.test/1",
    posterUrl: null,
    ...overrides,
  };
}

const SOURCES = ["livetv", "buffsports", "dlhd"];

describe("filterCatalog", () => {
  const events = [
    event({ id: "livetv:1" }),
    event({ id: "buffsports:soccer/live-x", source: "buffsports", sport: "Soccer" }),
    event({ id: "dlhd:1", source: "dlhd", sport: "Men's College Basketball 🏀", name: "Duke" }),
  ];

  test("genre by source id", () => {
    expect(filterCatalog(events, { genre: "dlhd" }, SOURCES).map((e) => e.id)).toEqual(["dlhd:1"]);
  });

  test("genre by category spans sources", () => {
    expect(filterCatalog(events, { genre: "Football" }, SOURCES).map((e) => e.id)).toEqual([
      "livetv:1",
      "buffsports:soccer/live-x",
    ]);
  });

  test("search matches name", () => {
    expect(filterCatalog(events, { search: "duke" }, SOURCES)).toHaveLength(1);
  });

  test("pages with skip", () => {
    const many = Array.from({ length: 250 }, (_, i) => event({ id: `livetv:${i}` }));
    expect(filterCatalog(many, undefined, SOURCES)).toHaveLength(CATALOG_PAGE_SIZE);
    expect(filterCatalog(many, { skip: "200" }, SOURCES)).toHaveLength(50);
    expect(filterCatalog(many, { skip: 200 }, SOURCES)[0].id).toBe("livetv:200");
    expect(filterCatalog(many, { skip: "garbage" }, SOURCES)[0].id).toBe("livetv:0");
  });
});

describe("genreOptions", () => {
  test("lists favourites, categories, then sources", () => {
    const opts = genreOptions(SOURCES);
    expect(opts[0]).toBe(FAVORITES_GENRE);
    expect(opts[1]).toBe("Football");
    expect(opts).toContain("Other");
    expect(opts.slice(-3)).toEqual(SOURCES);
  });
});

describe("toMeta", () => {
  test("produces a tv meta with live marker", () => {
    const meta = toMeta(event({ isLive: true, score: "1:0" }), "LiveTV.sx");
    expect(meta.type).toBe("tv");
    expect(meta.id).toBe("livetv:1");
    expect(meta.genres[0]).toBe("Football");
    expect(meta.description).toContain("🔴 LIVE");
    expect(meta.description).toContain("1:0");
    expect(meta.poster).toBeUndefined();
  });
});

describe("favourites in the catalog", () => {
  const favs = { teams: ["Legia"], leagues: [] };
  const events = [
    event({ id: "livetv:1", name: "Arsenal – Chelsea" }),
    event({ id: "livetv:2", name: "Legia Warszawa – Lech Poznań" }),
  ];

  test("favourites are pinned first and the genre filters to them", () => {
    expect(filterCatalog(events, undefined, SOURCES, favs).map((e) => e.id)).toEqual([
      "livetv:2",
      "livetv:1",
    ]);
    expect(
      filterCatalog(events, { genre: FAVORITES_GENRE }, SOURCES, favs).map((e) => e.id),
    ).toEqual(["livetv:2"]);
  });

  test("toMeta stars favourite names", () => {
    expect(toMeta(events[1], "LiveTV.sx", true).name).toBe("★ Legia Warszawa – Lech Poznań");
  });
});
