import { buffsportsConnector } from "./buffsports.js";
import { dlhdConnector } from "./dlhd.js";
import { livetvConnector } from "./livetv.js";
import type { SourceConnector } from "./types.js";

/**
 * The only place sources are wired in. Adding or removing a source means adding
 * or deleting its adapter file and its line here; order sets merge priority
 * (earlier wins as the primary listing of a merged match).
 */
const CONNECTORS: SourceConnector[] = [livetvConnector, buffsportsConnector, dlhdConnector];

const byId = new Map(CONNECTORS.map((c) => [c.id, c]));

export function listConnectors(): SourceConnector[] {
  return [...CONNECTORS];
}

export function getConnector(id: string): SourceConnector | undefined {
  return byId.get(id);
}

export function defaultSourceIds(): string[] {
  return CONNECTORS.map((c) => c.id);
}

export function parseSourceIds(input: string | undefined): string[] {
  if (!input?.trim()) return defaultSourceIds();
  const ids = input
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const valid = ids.filter((id) => byId.has(id));
  return valid.length > 0 ? valid : defaultSourceIds();
}
