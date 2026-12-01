/**
 * Time helpers. Sources publish schedules in different zones (livetv: the
 * zone shown on the page, DLHD: UK time, BuffStreams: ISO with offset), so
 * connectors convert to a UTC `startsAt` and the aggregator renders date/time
 * in the machine's local zone.
 */

/** Minutes east of UTC for an IANA zone at the given instant. */
export function zoneOffsetMinutes(zone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    timeZoneName: "longOffset",
  }).formatToParts(at);
  const label = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  return parseUtcOffset(label.replace(/^GMT/, "UTC")) ?? 0;
}

/**
 * Parse an offset label such as "UTC +1", "UTC-05:30", "GMT+2", "UTC" → minutes.
 * Returns null when the text has no recognisable offset.
 */
export function parseUtcOffset(label: string): number | null {
  const m = label.match(/(?:UTC|GMT)\s*(?:([+-])\s*(\d{1,2})(?::?(\d{2}))?)?/i);
  if (!m) return null;
  if (!m[1]) return 0;
  const minutes = parseInt(m[2], 10) * 60 + (m[3] ? parseInt(m[3], 10) : 0);
  return m[1] === "-" ? -minutes : minutes;
}

/** Normalise "9:10" → "09:10"; returns null for anything that is not H:MM / HH:MM. */
function normaliseTime(time: string): string | null {
  const m = time.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/**
 * Convert a wall-clock date+time in a fixed offset (minutes east of UTC) or an
 * IANA zone to an ISO UTC string. Returns null when date or time is missing.
 */
export function wallClockToUtc(date: string, time: string, zone: number | string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const hhmm = normaliseTime(time);
  if (!hhmm) return null;
  const asUtc = Date.parse(`${date}T${hhmm}:00Z`);
  if (Number.isNaN(asUtc)) return null;

  let offset: number;
  if (typeof zone === "number") {
    offset = zone;
  } else {
    // Two passes settle DST boundaries.
    offset = zoneOffsetMinutes(zone, new Date(asUtc));
    offset = zoneOffsetMinutes(zone, new Date(asUtc - offset * 60_000));
  }
  return new Date(asUtc - offset * 60_000).toISOString();
}

/** Local (process TZ) calendar date and HH:MM for an ISO instant. */
export function localDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

/** Today's date in the local zone as YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  return localDateTime(now.toISOString()).date;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Parse "Tuesday 01st Dec 2026", "1 December 2026", "2026-12-01" → "2026-12-01". */
export function parseLooseDate(text: string): string {
  const iso = text.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const m = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\.?,?\s+(\d{4})/);
  if (!m) return "";
  const month = MONTHS.findIndex((abbr) => m[2].toLowerCase().startsWith(abbr));
  if (month === -1) return "";
  return `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}
