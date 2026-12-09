import { describe, expect, test } from "bun:test";
import {
  addFavorite,
  favoriteTeamMatches,
  matchFavorite,
  pinFavorites,
  removeFavorite,
  upcomingFavorites,
} from "./favorites.js";
import type { LiveEvent } from "./types.js";

function ev(id: string, name: string, sport = "Poland. Ekstraklasa", startsAt?: string): LiveEvent {
  return {
    id,
    source: "livetv",
    name,
    slug: id,
    sport,
    time: "",
    date: "",
    startsAt: startsAt ?? null,
    score: null,
    isLive: false,
    url: "",
    posterUrl: null,
  };
}

describe("favoriteTeamMatches", () => {
  test("favourite words must all be in the team name", () => {
    expect(favoriteTeamMatches("Legia", "Legia Warszawa")).toBe(true);
    expect(favoriteTeamMatches("Real Madrid", "Real Madrid CF")).toBe(true);
    expect(favoriteTeamMatches("Real Madrid", "Real Sociedad")).toBe(false);
    expect(favoriteTeamMatches("Legia Warszawa", "Legia")).toBe(false);
  });

  test("squad qualifiers must agree", () => {
    expect(favoriteTeamMatches("Poland", "Poland U-21")).toBe(false);
    expect(favoriteTeamMatches("Poland U21", "Poland U-21")).toBe(true);
    expect(favoriteTeamMatches("Barcelona", "Barcelona (W)")).toBe(false);
  });
});

describe("matchFavorite / pinFavorites", () => {
  const favs = { teams: ["Legia"], leagues: ["Champions League"] };
  const a = ev("1", "Arsenal – Chelsea", "England. Premier League");
  const b = ev("2", "Lech Poznań – Legia Warszawa");
  const c = ev("3", "PSG – Bayern", "UEFA Champions League");
  const d = ev("4", "Wisła – Legionovia");

  test("matches teams on either side and leagues as text", () => {
    expect(matchFavorite(a, favs)).toBeNull();
    expect(matchFavorite(b, favs)).toBe("Legia");
    expect(matchFavorite(c, favs)).toBe("Champions League");
    expect(matchFavorite(d, favs)).toBeNull();
  });

  test("pins favourites, keeps order otherwise", () => {
    expect(pinFavorites([a, b, d, c], favs).map((e) => e.id)).toEqual(["2", "3", "1", "4"]);
    expect(pinFavorites([a, b], { teams: [], leagues: [] })).toEqual([a, b]);
  });
});

describe("upcomingFavorites", () => {
  const now = Date.parse("2026-12-09T18:00:00Z");
  const favs = { teams: ["Legia"], leagues: [] };
  test("window is [start-5min, start+minutesBefore]", () => {
    const soon = ev("1", "Legia – Lech", "x", "2026-12-09T18:10:00Z");
    const later = ev("2", "Legia – Wisła", "x", "2026-12-09T19:00:00Z");
    const justStarted = ev("3", "Legia – Pogoń", "x", "2026-12-09T17:57:00Z");
    const long = ev("4", "Legia – Górnik", "x", "2026-12-09T17:00:00Z");
    const other = ev("5", "Lech – Wisła", "x", "2026-12-09T18:05:00Z");
    const due = upcomingFavorites([soon, later, justStarted, long, other], favs, 15, now);
    expect(due.map((e) => e.id)).toEqual(["1", "3"]);
  });
});

describe("addFavorite / removeFavorite", () => {
  test("case-insensitive dedupe", () => {
    expect(addFavorite(["Legia"], " legia ")).toEqual(["Legia"]);
    expect(addFavorite(["Legia"], "Lech")).toEqual(["Legia", "Lech"]);
    expect(removeFavorite(["Legia", "Lech"], "LEGIA")).toEqual(["Lech"]);
  });
});
