import type { EventDetail, LiveEvent } from "../types.js";

export interface SourceConnector {
  /** Stable id used in composite event ids (`{id}:{nativeId}`) and --sources. */
  id: string;
  displayName: string;
  baseUrl: string;
  /** Environment variable that overrides `baseUrl` (shown in help and docs). */
  baseUrlEnv: string;
  listEvents(): Promise<LiveEvent[]>;
  getEventDetail(nativeId: string): Promise<EventDetail | null>;
}
