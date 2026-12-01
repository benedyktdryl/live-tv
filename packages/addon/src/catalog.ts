import { CATEGORIES, categorizeEvent } from "@live-tv/core";
import type { LiveEvent } from "@live-tv/core";

/** Stremio requests catalogs in pages; it asks for the next page via `skip`. */
export const CATALOG_PAGE_SIZE = 100;

export interface CatalogExtra {
  search?: string;
  genre?: string;
  skip?: string | number;
}

export interface StremioMeta {
  id: string;
  type: "tv";
  name: string;
  poster?: string;
  posterShape: "landscape";
  genres: string[];
  description: string;
  releaseInfo?: string;
}

/** Genre values offered in Stremio's filter dropdown: sport categories, then sources. */
export function genreOptions(sourceIds: string[]): string[] {
  return [...CATEGORIES.map((c) => c.name), "Other", ...sourceIds];
}

/** Apply Stremio catalog extras (genre, search, skip) to the event list. */
export function filterCatalog(
  events: LiveEvent[],
  extra: CatalogExtra | undefined,
  sourceIds: string[],
): LiveEvent[] {
  let filtered = events;

  if (extra?.genre) {
    const g = extra.genre.toLowerCase();
    if (sourceIds.includes(g)) {
      filtered = filtered.filter(
        (e) => e.source === g || (e.alsoOn ?? []).some((id) => id.startsWith(`${g}:`)),
      );
    } else {
      filtered = filtered.filter(
        (e) => categorizeEvent(e.sport).toLowerCase() === g || e.sport.toLowerCase().includes(g),
      );
    }
  }

  if (extra?.search) {
    const q = extra.search.toLowerCase();
    filtered = filtered.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.sport.toLowerCase().includes(q) ||
        e.source.toLowerCase().includes(q),
    );
  }

  const skip = Math.max(0, Number(extra?.skip ?? 0) || 0);
  return filtered.slice(skip, skip + CATALOG_PAGE_SIZE);
}

export function toMeta(event: LiveEvent, sourceName: string): StremioMeta {
  const when = event.isLive
    ? "🔴 LIVE"
    : [event.date ? `📅 ${event.date}` : "⏳ Upcoming", event.time ? `⏰ ${event.time}` : null]
        .filter(Boolean)
        .join("  ");
  return {
    id: event.id,
    type: "tv",
    name: event.name,
    ...(event.posterUrl ? { poster: event.posterUrl } : {}),
    posterShape: "landscape",
    genres: [categorizeEvent(event.sport), event.sport, sourceName].filter(Boolean),
    description: [`[${sourceName}]`, when, event.score ? `🏆 ${event.score}` : null, event.sport]
      .filter(Boolean)
      .join("  "),
    releaseInfo: event.isLive ? "LIVE" : [event.date, event.time].filter(Boolean).join(" "),
  };
}
