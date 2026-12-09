import type { StreamLink } from "./types.js";
import { resolveEmbedStream } from "./embed-resolver.js";
import { formatQuality, isHlsUrl, probeHls } from "./stream-probe.js";
import type { ProbeStatus } from "./stream-probe.js";
import { languageLabel } from "./language.js";

/**
 * Where this process reaches the AceStream engine (health checks).
 * In docker-compose this is the service name, e.g. `acestream`.
 */
export function aceEngineBase(): string {
  const host = process.env.ACE_ENGINE_HOST ?? "127.0.0.1";
  const port = process.env.ACE_ENGINE_PORT ?? "6878";
  return `http://${host}:${port}`;
}

/**
 * Engine base URL put into stream URLs handed to players (VLC, Stremio, a TV).
 * Must be reachable from the *player*, not from this process: for a TV on the
 * LAN set ACE_PUBLIC_URL=http://<this-machine-LAN-IP>:6878. Defaults to the
 * internal engine address, which is right when player and engine share a host.
 */
export function acePublicBase(): string {
  const explicit = process.env.ACE_PUBLIC_URL?.trim();
  return explicit ? explicit.replace(/\/+$/, "") : aceEngineBase();
}

export function aceStreamUrl(hash: string): string {
  return `${acePublicBase()}/ace/getstream?content_id=${hash}`;
}

export interface ResolvedStream {
  /** Display name shown in Stremio stream picker */
  name: string;
  /** The URL to stream (VLC / Stremio player). Empty string when isExternal is true. */
  url: string;
  /** Short provider tag shown under stream name */
  description: string;
  /**
   * When true this is a browser-embed link (Aliez, Voodc, etc.) that cannot be
   * played directly. Stremio should open it with externalUrl; the CLI should
   * open the system browser.
   */
  isExternal: boolean;
  /** What the URL is: AceStream, YouTube, a direct HLS playlist, or a browser embed. */
  kind?: "acestream" | "youtube" | "hls" | "embed";
  /** ISO 639-1 commentary language, when known. */
  language?: string | null;
  /** Source user rating 0–100. */
  rating?: number | null;
  /** Source-stated bitrate in kbps ("8000kbps" → 8000). */
  kbps?: number | null;
  /** From the HLS probe: tallest variant height and highest bandwidth (bps). */
  height?: number | null;
  bandwidth?: number | null;
  /** HLS probe result; "unknown" when not probed. */
  status?: ProbeStatus;
}

function parseKbps(bitrate: string | null): number | null {
  const n = bitrate ? parseInt(bitrate, 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function linkMeta(link: StreamLink) {
  return {
    language: link.language ?? null,
    rating: link.rating ?? null,
    kbps: parseKbps(link.bitrate),
    status: "unknown" as const,
  };
}

/**
 * Check whether the local AceStream engine is reachable.
 */
export async function isAceEngineAvailable(): Promise<boolean> {
  try {
    const res = await fetch(`${aceEngineBase()}/webui/api/service?method=get_version`, {
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Convert a raw stream link into one or more resolved stream objects.
 *
 * AceStream hashes produce two options:
 *   A) acestream://HASH  — opened by AceStream app if installed (URI scheme)
 *   B) http://ACE_ENGINE/ace/getstream?content_id=HASH — requires running engine
 *
 * Web-player embeds (Aliez, Voodc, etc.) are marked isExternal=true so callers
 * know to open them in a browser rather than attempt direct playback.
 */
export function resolveStream(link: StreamLink): ResolvedStream[] {
  if (link.type === "acestream") {
    const hash = link.url.replace("acestream://", "");
    const bitrate = link.bitrate ? ` · ${link.bitrate}` : "";
    return [
      {
        name: `AceStream${bitrate}`,
        url: link.url,
        description: "AceStream app / URI handler",
        isExternal: false,
        kind: "acestream",
        ...linkMeta(link),
      },
      {
        name: `AceStream Engine${bitrate}`,
        url: aceStreamUrl(hash),
        description: `Engine at ${acePublicBase().replace(/^https?:\/\//, "")}`,
        isExternal: false,
        kind: "acestream",
        ...linkMeta(link),
      },
    ];
  }

  if (link.type === "youtube") {
    return [
      {
        name: "YouTube",
        url: link.url,
        description: "YouTube broadcast",
        isExternal: false,
        kind: "youtube",
        ...linkMeta(link),
      },
    ];
  }

  const bitrate = link.bitrate ? ` · ${link.bitrate}` : "";

  // Some sources hand out the playlist itself (BuffStreams "HLS").
  if (isHlsUrl(link.url)) {
    return [
      {
        name: `${link.provider}${bitrate} (HLS)`,
        url: link.url,
        description: "Direct HLS stream — no browser needed",
        isExternal: false,
        kind: "hls",
        ...linkMeta(link),
      },
    ];
  }

  // Web-player embeds — these are HTML pages, not direct streams.
  // Mark isExternal so callers open them in a browser.
  return [
    {
      name: `${link.provider}${bitrate}`,
      url: link.url,
      description: `Web embed — opens in browser`,
      isExternal: true,
      kind: "embed",
      ...linkMeta(link),
    },
  ];
}

/**
 * Resolve all stream links for an event.
 * Order: acestream first (highest bitrate), then youtube, then web embeds.
 */
export function resolveStreams(links: StreamLink[]): ResolvedStream[] {
  const sorted = [...links].sort((a, b) => {
    const rank = (t: StreamLink["type"]) => (t === "acestream" ? 0 : t === "youtube" ? 1 : 2);
    const dr = rank(a.type) - rank(b.type);
    if (dr !== 0) return dr;
    return parseInt(b.bitrate ?? "0") - parseInt(a.bitrate ?? "0");
  });

  return sorted.flatMap(resolveStream);
}

/**
 * Return the best URL for direct VLC playback.
 * Prefers the AceStream engine HTTP URL, falls back to YouTube, ignores web embeds.
 */
export function bestVlcUrl(links: StreamLink[]): string | null {
  const ace = links.find((l) => l.type === "acestream");
  if (ace) {
    const hash = ace.url.replace("acestream://", "");
    return aceStreamUrl(hash);
  }
  const yt = links.find((l) => l.type === "youtube");
  return yt?.url ?? null;
}

/**
 * Return the best URL to open in a browser (web embeds, YouTube fallback).
 * Returns null if there are no browser-openable streams.
 */
export function bestBrowserUrl(links: StreamLink[]): string | null {
  const web = links.find((l) => l.type === "webplayer");
  if (web) return web.url;
  const yt = links.find((l) => l.type === "youtube");
  return yt?.url ?? null;
}

/**
 * Like resolveStreams but also attempts HLS extraction for webplayer entries.
 *
 * For each web embed stream this:
 *   1. Fetches the embed page (Aliez, Voodc, …) and looks for a .m3u8 URL
 *   2. If found → returns it as a direct (non-external) stream, playable in VLC/Stremio
 *   3. If not   → keeps the original browser-open entry as a fallback
 *
 * Extraction is attempted in parallel across all web embed links.
 */
export async function resolveStreamsAsync(links: StreamLink[]): Promise<ResolvedStream[]> {
  const resolved = resolveStreams(links);

  const enriched = await Promise.all(
    resolved.map(async (stream) => {
      if (!stream.isExternal) return stream;

      const m3u8 = await resolveEmbedStream(stream.url);
      if (!m3u8) return stream; // keep as browser-open fallback

      return {
        ...stream,
        name: `${stream.name} (HLS)`,
        url: m3u8,
        description: `Direct HLS stream — no browser needed`,
        isExternal: false,
        kind: "hls",
      } satisfies ResolvedStream;
    }),
  );

  return enriched;
}

export interface PrepareOptions {
  /** Preferred languages, most wanted first; streams in them are listed first. */
  languages?: string[];
  /** Probe resolved HLS playlists for quality and liveness (experimental). */
  probe?: boolean;
  /** Drop streams the probe found dead (only when at least one stream survives). */
  hideDead?: boolean;
}

export interface PreparedStreams {
  streams: ResolvedStream[];
  /** How many dead streams were left out. */
  hiddenDead: number;
}

/** Fill height/bandwidth/status for every HLS stream, in parallel. */
export async function probeStreams(streams: ResolvedStream[]): Promise<ResolvedStream[]> {
  return Promise.all(
    streams.map(async (s) => {
      if (s.kind !== "hls") return s;
      const probe = await probeHls(s.url);
      return { ...s, ...probe };
    }),
  );
}

const KIND_RANK: Record<NonNullable<ResolvedStream["kind"]>, number> = {
  acestream: 0,
  youtube: 1,
  hls: 2,
  embed: 3,
};
const STATUS_RANK: Record<ProbeStatus, number> = { ok: 0, unknown: 1, dead: 2 };

/**
 * Order streams for display:
 *   1. preferred language (in the given order), then unknown, then others
 *   2. streams the probe found dead go last
 *   3. directly playable before browser embeds; AceStream → YouTube → HLS
 *   4. checked-alive before unchecked, then higher resolution / bitrate,
 *      then higher user rating
 * Ties keep the original order (so both AceStream variants stay together).
 */
export function rankStreams(streams: ResolvedStream[], languages: string[] = []): ResolvedStream[] {
  const langRank = (code: string | null | undefined) => {
    if (!code) return languages.length;
    const i = languages.indexOf(code);
    return i === -1 ? languages.length + 1 : i;
  };
  const keyed = streams.map((s, i) => ({ s, i }));
  keyed.sort((x, y) => {
    const a = x.s;
    const b = y.s;
    return (
      langRank(a.language) - langRank(b.language) ||
      Number(a.status === "dead") - Number(b.status === "dead") ||
      Number(a.isExternal) - Number(b.isExternal) ||
      KIND_RANK[a.kind ?? "embed"] - KIND_RANK[b.kind ?? "embed"] ||
      STATUS_RANK[a.status ?? "unknown"] - STATUS_RANK[b.status ?? "unknown"] ||
      (b.height ?? 0) - (a.height ?? 0) ||
      (b.bandwidth ?? (b.kbps ?? 0) * 1000) - (a.bandwidth ?? (a.kbps ?? 0) * 1000) ||
      (b.rating ?? -1) - (a.rating ?? -1) ||
      x.i - y.i
    );
  });
  return keyed.map((k) => k.s);
}

/** "🇬🇧 EN · 720p · 2.5 Mb/s · 👍 95%" — the facts worth showing next to a stream. */
export function streamTags(s: ResolvedStream): string {
  const parts: string[] = [];
  const lang = languageLabel(s.language);
  if (lang) parts.push(lang);
  const quality = formatQuality(s);
  if (quality) parts.push(quality);
  if (s.status === "dead") parts.push("✗ offline");
  if (s.rating != null) parts.push(`👍 ${s.rating}%`);
  return parts.join(" · ");
}

/**
 * Full pipeline used by the CLI and the Stremio add-on: resolve embeds to HLS,
 * optionally probe playlists, hide dead ones, and rank by language and quality.
 */
export async function prepareStreams(
  links: StreamLink[],
  options: PrepareOptions = {},
): Promise<PreparedStreams> {
  let streams = await resolveStreamsAsync(links);
  if (options.probe) streams = await probeStreams(streams);

  let hiddenDead = 0;
  if (options.hideDead) {
    const alive = streams.filter((s) => s.status !== "dead");
    if (alive.length > 0) {
      hiddenDead = streams.length - alive.length;
      streams = alive;
    }
  }
  return { streams: rankStreams(streams, options.languages), hiddenDead };
}
