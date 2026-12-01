import { parseCompositeId, normalizeEventId } from "./ids.js";
import type { EventDetail, LiveEvent, StreamLink } from "./types.js";
import {
  getConnector,
  parseSourceIds,
  defaultSourceIds,
  listConnectors,
} from "./connectors/registry.js";
import { mergeEvents } from "./merge.js";
import { localDateTime } from "./time.js";

export { parseSourceIds, defaultSourceIds };

/** Non-live events that started longer ago than this are dropped as stale. */
const STALE_AFTER_MS = 8 * 60 * 60 * 1000;

function sortMergedEvents(events: LiveEvent[]): LiveEvent[] {
  return [...events].sort((a, b) => {
    if (a.isLive && !b.isLive) return -1;
    if (!a.isLive && b.isLive) return 1;
    if (a.startsAt && b.startsAt && a.startsAt !== b.startsAt) {
      return a.startsAt.localeCompare(b.startsAt);
    }
    if (a.date !== b.date) return (a.date || "9999").localeCompare(b.date || "9999");
    return a.time.localeCompare(b.time);
  });
}

/** Render date/time in the local zone when the UTC start is known. */
export function localizeEvent(event: LiveEvent): LiveEvent {
  if (!event.startsAt) return event;
  const { date, time } = localDateTime(event.startsAt);
  return { ...event, date, time };
}

export function isStale(event: LiveEvent, now = Date.now()): boolean {
  if (event.isLive || !event.startsAt) return false;
  return Date.parse(event.startsAt) < now - STALE_AFTER_MS;
}

/** Localize, drop stale entries, merge duplicates across sources, sort. */
export function normalizeEvents(events: LiveEvent[], sourceOrder: string[]): LiveEvent[] {
  const fresh = events.map(localizeEvent).filter((e) => !isStale(e));
  return sortMergedEvents(mergeEvents(fresh, sourceOrder));
}

/**
 * Fetch and merge events from the given connectors.
 * A failing source is logged and skipped; others still contribute.
 */
export async function fetchEventsFromSources(sourceIds?: string[]): Promise<LiveEvent[]> {
  const ids = sourceIds ?? defaultSourceIds();
  const results = await Promise.allSettled(
    ids.map(async (sourceId) => {
      const connector = getConnector(sourceId);
      if (!connector) throw new Error(`Unknown source: ${sourceId}`);
      return connector.listEvents();
    }),
  );

  const all: LiveEvent[] = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const sourceId = ids[i];
    if (result.status === "fulfilled") {
      all.push(...result.value);
    } else {
      console.warn(`[aggregator] ${sourceId} failed:`, result.reason);
    }
  }

  return normalizeEvents(
    all,
    listConnectors().map((c) => c.id),
  );
}

/** Default: all registered sources. */
export async function fetchEvents(sourceIds?: string[]): Promise<LiveEvent[]> {
  const envSources = process.env.LIVE_TV_SOURCES;
  const ids = sourceIds ?? (envSources ? parseSourceIds(envSources) : undefined);
  return fetchEventsFromSources(ids);
}

async function fetchSingleDetail(eventId: string): Promise<EventDetail | null> {
  const parsed = parseCompositeId(normalizeEventId(eventId));
  if (!parsed) return null;
  const connector = getConnector(parsed.source);
  if (!connector) return null;
  return connector.getEventDetail(parsed.nativeId);
}

/**
 * Fetch stream details for an event. When `alsoOn` lists the same match on
 * other sources, their streams are appended (labelled with the source name).
 */
export async function fetchEventDetail(
  eventId: string,
  alsoOn: string[] = [],
): Promise<EventDetail | null> {
  if (alsoOn.length === 0) return fetchSingleDetail(eventId);

  const [primary, ...others] = await Promise.all(
    [eventId, ...alsoOn].map((id) => fetchSingleDetail(id).catch(() => null)),
  );
  const base = primary ?? others.find((d): d is EventDetail => d !== null);
  if (!base) return null;

  const seen = new Set<string>();
  const streams: StreamLink[] = [];
  for (const detail of [primary, ...others]) {
    if (!detail) continue;
    const label = getConnector(detail.source)?.displayName ?? detail.source;
    for (const s of detail.streams) {
      if (seen.has(s.url)) continue;
      seen.add(s.url);
      const provider =
        detail === base || s.provider === label ? s.provider : `${label} · ${s.provider}`;
      streams.push({ ...s, provider });
    }
  }
  return { ...base, streams };
}
