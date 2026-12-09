/**
 * Favourite teams and leagues: pinned to the top of event lists and the
 * source of `livetv notify` alerts.
 */
import type { LiveTvConfig } from "./config.js";
import { splitTeams, teamTokens } from "./merge.js";
import type { LiveEvent } from "./types.js";

export type Favorites = LiveTvConfig["favorites"];

const isQualifier = (t: string) => t === "w" || /^u\d{2}$/.test(t);

/**
 * A favourite team matches when all its words appear in the team name and the
 * squad qualifiers agree: "Legia" ⊆ "Legia Warszawa", but "Poland" does not
 * match "Poland U-21" and "Real Madrid" does not match "Real Sociedad".
 */
export function favoriteTeamMatches(favorite: string, team: string): boolean {
  const fav = teamTokens(favorite);
  const name = teamTokens(team);
  if (fav.size === 0) return false;
  for (const t of fav) if (!name.has(t)) return false;
  for (const t of name) if (isQualifier(t) && !fav.has(t)) return false;
  return true;
}

function eventTeams(event: LiveEvent): string[] {
  const teams = splitTeams(event.name);
  return teams ?? [event.name];
}

/** The favourite (team or league) an event matches, or null. */
export function matchFavorite(event: LiveEvent, favorites: Favorites): string | null {
  const teams = eventTeams(event);
  for (const fav of favorites.teams) {
    if (teams.some((team) => favoriteTeamMatches(fav, team))) return fav;
  }
  const haystack = `${event.sport} ${event.name}`.toLowerCase();
  for (const league of favorites.leagues) {
    const needle = league.trim().toLowerCase();
    if (needle && haystack.includes(needle)) return league;
  }
  return null;
}

export function isFavorite(event: LiveEvent, favorites: Favorites): boolean {
  return matchFavorite(event, favorites) !== null;
}

/** Favourites first, everything else after; order within each group is kept. */
export function pinFavorites(events: LiveEvent[], favorites: Favorites): LiveEvent[] {
  if (favorites.teams.length === 0 && favorites.leagues.length === 0) return events;
  const fav: LiveEvent[] = [];
  const rest: LiveEvent[] = [];
  for (const e of events) (isFavorite(e, favorites) ? fav : rest).push(e);
  return [...fav, ...rest];
}

/**
 * Favourite events starting within the next `minutesBefore` minutes (or that
 * kicked off less than 5 minutes ago, so a late poll still alerts).
 */
export function upcomingFavorites(
  events: LiveEvent[],
  favorites: Favorites,
  minutesBefore: number,
  now = Date.now(),
): LiveEvent[] {
  return events.filter((e) => {
    if (!e.startsAt || !isFavorite(e, favorites)) return false;
    const start = Date.parse(e.startsAt);
    return start - now <= minutesBefore * 60_000 && now - start <= 5 * 60_000;
  });
}

/** Add a name to a favourites list unless an equal one (case-insensitive) is there. */
export function addFavorite(list: string[], name: string): string[] {
  const clean = name.trim();
  if (!clean || list.some((x) => x.toLowerCase() === clean.toLowerCase())) return list;
  return [...list, clean];
}

export function removeFavorite(list: string[], name: string): string[] {
  const key = name.trim().toLowerCase();
  return list.filter((x) => x.toLowerCase() !== key);
}
