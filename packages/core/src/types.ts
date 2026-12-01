export interface LiveEvent {
  /** Composite id: `{source}:{nativeId}` */
  id: string;
  /** Connector id (livetv, buffsports, dlhd, strumyk) */
  source: string;
  name: string;
  slug: string;
  sport: string;
  /** HH:MM start time, or "" when not parseable */
  time: string;
  /** ISO date "YYYY-MM-DD", or "" when not parseable */
  date: string;
  /**
   * Start instant in UTC (ISO 8601), when the source's time zone is known.
   * The aggregator re-derives `date`/`time` from it in the local zone.
   */
  startsAt?: string | null;
  /** Composite ids of the same match on other sources (set by the aggregator merge). */
  alsoOn?: string[];
  score: string | null;
  isLive: boolean;
  url: string;
  posterUrl: string | null;
}

export interface StreamLink {
  type: "acestream" | "webplayer" | "youtube";
  url: string;
  bitrate: string | null;
  provider: string;
}

export interface EventDetail extends LiveEvent {
  streams: StreamLink[];
}
