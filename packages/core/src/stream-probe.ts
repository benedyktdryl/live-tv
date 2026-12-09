/**
 * HLS probe (experimental, on by default; config `experimental.hlsProbe`).
 *
 * Fetches a resolved .m3u8 the way a player would and reads it:
 *   - master playlist → best variant's RESOLUTION / BANDWIDTH ("720p · 2.5 Mb/s")
 *   - any valid playlist → the stream is alive
 *   - HTTP error / not a playlist / refused connection → dead
 *   - timeout → unknown (slow is not the same as dead)
 */

export type ProbeStatus = "ok" | "dead" | "unknown";

export interface HlsInfo {
  /** Tallest variant height in pixels (720 for 1280x720). */
  height: number | null;
  /** Highest variant bandwidth in bits per second. */
  bandwidth: number | null;
}

export interface ProbeResult extends HlsInfo {
  status: ProbeStatus;
}

const PROBE_TIMEOUT_MS = 5_000;

const PROBE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  Accept: "application/vnd.apple.mpegurl, application/x-mpegURL, */*",
};

/** Parse playlist text. Returns null when it is not an HLS playlist at all. */
export function parseHlsPlaylist(text: string): HlsInfo | null {
  if (!text.trimStart().startsWith("#EXTM3U")) return null;
  let height: number | null = null;
  let bandwidth: number | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("#EXT-X-STREAM-INF:")) continue;
    const res = line.match(/RESOLUTION=(\d+)x(\d+)/i);
    if (res) height = Math.max(height ?? 0, parseInt(res[2], 10));
    const bw = line.match(/[:,]BANDWIDTH=(\d+)/i);
    if (bw) bandwidth = Math.max(bandwidth ?? 0, parseInt(bw[1], 10));
  }
  return { height, bandwidth };
}

/** "1080p · 4.5 Mb/s", "720p", "2.5 Mb/s" or "" when nothing is known. */
export function formatQuality(info: Partial<HlsInfo> | null | undefined): string {
  if (!info) return "";
  const parts: string[] = [];
  if (info.height) parts.push(`${info.height}p`);
  if (info.bandwidth) {
    const mbps = info.bandwidth / 1_000_000;
    parts.push(mbps >= 1 ? `${mbps.toFixed(1)} Mb/s` : `${Math.round(info.bandwidth / 1000)} kb/s`);
  }
  return parts.join(" · ");
}

function isTimeout(err: unknown): boolean {
  const name = (err as { name?: string })?.name;
  return name === "TimeoutError" || name === "AbortError";
}

export async function probeHls(url: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<ProbeResult> {
  const unknown: ProbeResult = { status: "unknown", height: null, bandwidth: null };
  try {
    const res = await fetch(url, {
      headers: PROBE_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
      // @ts-ignore — Bun-specific TLS option; many stream hosts have bad chains
      tls: { rejectUnauthorized: false },
    });
    if (!res.ok) return { ...unknown, status: "dead" };
    const info = parseHlsPlaylist(await res.text());
    return info ? { status: "ok", ...info } : { ...unknown, status: "dead" };
  } catch (err) {
    return isTimeout(err) ? unknown : { ...unknown, status: "dead" };
  }
}

/** True for URLs that are already an HLS playlist (no embed page to resolve). */
export function isHlsUrl(url: string): boolean {
  return /\.m3u8(?:$|[?#])/i.test(url);
}
