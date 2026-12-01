/**
 * Cross-source merging: the same match is often listed by livetv, DLHD and
 * BuffStreams under slightly different names. We merge events whose two teams
 * match and whose start times are close, keeping the first source (registry
 * order) as the primary entry and recording the others in `alsoOn`.
 */
import type { LiveEvent } from "./types.js";

/** Start times further apart than this are never the same match. */
const MAX_START_DIFF_MS = 30 * 60 * 1000;

/** Club-form noise that differs between sources ("FK Gaziantep" vs "Gaziantep"). */
const STOPWORDS = new Set(["fc", "fk", "sc", "cf", "afc", "cd", "sk", "club", "the", "de"]);

const SYNONYMS: Record<string, string> = { utd: "united", women: "w", womens: "w" };

/** Split "Team A – Team B" / "Comp : A vs B" / "A v. B" into two team names. */
export function splitTeams(name: string): [string, string] | null {
  const withoutComp = name.includes(" : ") ? name.slice(name.lastIndexOf(" : ") + 3) : name;
  const parts = withoutComp.split(/\s+(?:vs\.?|v\.?|–|—|-)\s+/i);
  if (parts.length !== 2) return null;
  const [a, b] = parts.map((p) => p.trim());
  return a && b ? [a, b] : null;
}

/** Normalised token set for a team name. */
export function teamTokens(team: string): Set<string> {
  const cleaned = team
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\bu-(\d{2})\b/g, "u$1")
    .replace(/\(w\)/g, " w ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ");
  const tokens = cleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => SYNONYMS[t] ?? t)
    .filter((t) => !STOPWORDS.has(t));
  return new Set(tokens);
}

function isSubset(a: Set<string>, b: Set<string>): boolean {
  for (const t of a) if (!b.has(t)) return false;
  return true;
}

/** Squad qualifiers that must agree: youth ("u17") and women's ("w") teams. */
const isQualifier = (t: string) => t === "w" || /^u\d{2}$/.test(t);

function qualifiers(tokens: Set<string>): string {
  return [...tokens].filter(isQualifier).sort().join(",");
}

/**
 * Same team when squad qualifiers agree and one name's tokens are contained in
 * the other's ("Kyoto" ⊆ "Kyoto Sanga", but "Senegal" ≠ "Senegal U-17").
 */
export function teamsMatch(a: string, b: string): boolean {
  const ta = teamTokens(a);
  const tb = teamTokens(b);
  if (ta.size === 0 || tb.size === 0) return false;
  if (qualifiers(ta) !== qualifiers(tb)) return false;
  return isSubset(ta, tb) || isSubset(tb, ta);
}

export function sameMatch(a: LiveEvent, b: LiveEvent): boolean {
  if (a.source === b.source) return false;
  if (!a.startsAt || !b.startsAt) return false;
  if (Math.abs(Date.parse(a.startsAt) - Date.parse(b.startsAt)) > MAX_START_DIFF_MS) return false;
  const ta = splitTeams(a.name);
  const tb = splitTeams(b.name);
  if (!ta || !tb) return false;
  return (
    (teamsMatch(ta[0], tb[0]) && teamsMatch(ta[1], tb[1])) ||
    (teamsMatch(ta[0], tb[1]) && teamsMatch(ta[1], tb[0]))
  );
}

/**
 * Merge duplicates across sources. `sourceOrder` decides which listing becomes
 * the primary entry (earlier wins). Events without `startsAt` are kept as-is.
 */
export function mergeEvents(events: LiveEvent[], sourceOrder: string[]): LiveEvent[] {
  const rank = (e: LiveEvent) => {
    const i = sourceOrder.indexOf(e.source);
    return i === -1 ? sourceOrder.length : i;
  };
  const ordered = [...events].sort((a, b) => rank(a) - rank(b));
  const timed = ordered
    .filter((e) => e.startsAt)
    .sort((a, b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!));

  const absorbedBy = new Map<string, LiveEvent>();
  const merged = new Map<string, LiveEvent>();

  for (const event of ordered) {
    if (absorbedBy.has(event.id)) continue;
    let primary: LiveEvent = { ...event };
    if (event.startsAt) {
      const start = Date.parse(event.startsAt);
      const usedSources = new Set([event.source]);
      for (const other of timed) {
        const diff = Date.parse(other.startsAt!) - start;
        if (diff < -MAX_START_DIFF_MS) continue;
        if (diff > MAX_START_DIFF_MS) break;
        if (other.id === event.id || absorbedBy.has(other.id) || merged.has(other.id)) continue;
        if (usedSources.has(other.source) || rank(other) < rank(event)) continue;
        if (!sameMatch(event, other)) continue;
        usedSources.add(other.source);
        absorbedBy.set(other.id, primary);
        primary = {
          ...primary,
          isLive: primary.isLive || other.isLive,
          score: primary.score ?? other.score,
          posterUrl: primary.posterUrl ?? other.posterUrl,
          alsoOn: [...(primary.alsoOn ?? []), other.id],
        };
      }
    }
    merged.set(event.id, primary);
  }

  return [...merged.values()];
}
