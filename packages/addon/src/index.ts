import { createRequire } from "module";
import {
  fetchEvents,
  fetchEventDetail,
  prepareStreams,
  streamTags,
  loadConfig,
  effectiveLanguages,
  isFavorite,
  parseSourceIds,
  defaultSourceIds,
  listConnectors,
  normalizeEventId,
  VERSION,
} from "@live-tv/core";
import type { LiveTvConfig, ResolvedStream } from "@live-tv/core";
import { filterCatalog, genreOptions, toMeta } from "./catalog.js";
import type { CatalogExtra } from "./catalog.js";

const require = createRequire(import.meta.url);
const { addonBuilder, serveHTTP } = require("stremio-addon-sdk");

const PORT = parseInt(process.env.PORT ?? "7000", 10);

const SOURCE_IDS =
  process.env.LIVE_TV_SOURCES != null
    ? parseSourceIds(process.env.LIVE_TV_SOURCES)
    : defaultSourceIds();

const ID_PREFIXES = SOURCE_IDS.map((id) => `${id}:`);

// ─── Settings ─────────────────────────────────────────────────────────────────
// Same config.json as the CLI (mount it and set LIVETV_CONFIG_DIR in a container;
// LIVETV_LANGUAGES / LIVETV_HLS_PROBE / LIVETV_HIDE_DEAD_STREAMS override it).
// Re-read with every catalog refresh so edits apply without a restart.

let config: LiveTvConfig = loadConfig();

// ─── TTL cache ────────────────────────────────────────────────────────────────

const EVENTS_TTL_MS = 5 * 60 * 1000;

let eventsCache: Awaited<ReturnType<typeof fetchEvents>> = [];
let eventsCachedAt = 0;

async function getCachedEvents() {
  if (Date.now() - eventsCachedAt < EVENTS_TTL_MS) return eventsCache;
  config = loadConfig();
  try {
    eventsCache = await fetchEvents(SOURCE_IDS);
    eventsCachedAt = Date.now();
    console.log(`[cache] refreshed ${eventsCache.length} events from ${SOURCE_IDS.join(", ")}`);
  } catch (err) {
    console.error("[cache] failed to refresh events:", err);
  }
  return eventsCache;
}

const detailCache = new Map<
  string,
  { data: Awaited<ReturnType<typeof fetchEventDetail>>; at: number }
>();
const DETAIL_TTL_MS = 2 * 60 * 1000;

async function getCachedDetail(compositeId: string) {
  const cached = detailCache.get(compositeId);
  if (cached && Date.now() - cached.at < DETAIL_TTL_MS) return cached.data;
  // Merged events carry the same match's ids on other sources; fetch them all.
  const alsoOn = eventsCache.find((e) => e.id === compositeId)?.alsoOn ?? [];
  const data = await fetchEventDetail(compositeId, alsoOn);
  if (data) detailCache.set(compositeId, { data, at: Date.now() });
  return data;
}

const sourceNames = new Map(listConnectors().map((c) => [c.id, c.displayName]));
const sourceName = (id: string) => sourceNames.get(id) ?? id;

/** "LiveTV.sx + DaddyLive (DLHD)" for merged events. */
function sourceLabel(event: { source: string; alsoOn?: string[] }): string {
  const others = (event.alsoOn ?? []).map((id) => sourceName(id.split(":")[0]));
  return [sourceName(event.source), ...others].join(" + ");
}

// ─── Addon manifest ──────────────────────────────────────────────────────────

const builder = new addonBuilder({
  id: "community.live-tv-multi",
  version: VERSION,
  name: "live-tv Multi-Source Sports",
  description: `Live sports from ${listConnectors()
    .filter((c) => SOURCE_IDS.includes(c.id))
    .map((c) => c.displayName)
    .join(", ")}. AceStream and HLS play in Stremio; web embeds need a browser.`,
  logo: "https://cdn.livetv861.me/img/icons/default.gif",
  background: "https://cdn.livetv861.me/img/desktop/ltvbg_1200.png",
  types: ["tv"],
  catalogs: [
    {
      type: "tv",
      id: "live-tv-sports",
      name: "live-tv Sports",
      extra: [
        { name: "search", isRequired: false },
        { name: "genre", isRequired: false, options: genreOptions(SOURCE_IDS) },
        { name: "skip", isRequired: false },
      ],
    },
  ],
  // "meta" is required: Stremio opens the detail page of custom-id items via the
  // add-on's meta handler before it asks for streams.
  resources: ["catalog", "meta", "stream"],
  idPrefixes: ID_PREFIXES,
  behaviorHints: {
    configurable: false,
  },
});

// ─── Catalog handler ─────────────────────────────────────────────────────────

builder.defineCatalogHandler(async (args: { type: string; id: string; extra?: CatalogExtra }) => {
  const events = await getCachedEvents();
  const page = filterCatalog(events, args.extra, SOURCE_IDS, config.favorites);
  return {
    metas: page.map((e) => toMeta(e, sourceLabel(e), isFavorite(e, config.favorites))),
  };
});

// ─── Meta handler ────────────────────────────────────────────────────────────

builder.defineMetaHandler(async (args: { type: string; id: string }) => {
  const compositeId = normalizeEventId(args.id);
  const cached = (await getCachedEvents()).find((e) => e.id === compositeId);
  const event = cached ?? (await getCachedDetail(compositeId));
  if (!event) return { meta: null };
  return { meta: toMeta(event, sourceLabel(event), isFavorite(event, config.favorites)) };
});

// ─── Stream handler ──────────────────────────────────────────────────────────

builder.defineStreamHandler(async (args: { type: string; id: string }) => {
  const compositeId = normalizeEventId(args.id);
  if (!compositeId.includes(":")) return { streams: [] };

  const detail = await getCachedDetail(compositeId);
  if (!detail) return { streams: [] };

  const { streams: resolved, hiddenDead } = await prepareStreams(detail.streams, {
    languages: effectiveLanguages(config),
    probe: config.experimental.hlsProbe,
    hideDead: config.streams.hideDead,
  });

  if (resolved.length === 0) {
    console.log(`[streams] no streams found for event ${compositeId}`);
    return {
      streams: [
        {
          name: "No streams available",
          url: detail.url,
          description: "Check back closer to event start time",
          externalUrl: detail.url,
        },
      ],
    };
  }

  const streams = resolved.map((s: ResolvedStream) => {
    // Stremio shows `name` as the left badge and `description` as the detail lines.
    const tags = streamTags(s);
    const description = tags ? `${tags}\n${s.description}` : s.description;
    if (s.isExternal) {
      return {
        name: s.name,
        description,
        externalUrl: s.url,
      };
    }
    return {
      name: s.name,
      url: s.url,
      description,
      behaviorHints: {
        notWebReady: s.url.startsWith("acestream://"),
      },
    };
  });

  console.log(
    `[streams] returning ${streams.length} streams for ${compositeId}` +
      (hiddenDead ? ` (${hiddenDead} offline hidden)` : ""),
  );
  return { streams };
});

// ─── Start server ─────────────────────────────────────────────────────────────

const addonInterface = builder.getInterface();

serveHTTP(addonInterface, { port: PORT }).then(({ url }: { url: string }) => {
  console.log(`\n╔══════════════════════════════════════════╗`);
  console.log(`║  live-tv Stremio Add-on is running!      ║`);
  console.log(`╠══════════════════════════════════════════╣`);
  console.log(`║  Sources: ${SOURCE_IDS.join(", ").padEnd(28)}║`);
  console.log(`║  Manifest: ${url.padEnd(31)}║`);
  console.log(`╚══════════════════════════════════════════╝\n`);

  getCachedEvents();
});
