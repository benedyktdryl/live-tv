import { afterAll, describe, expect, test } from "bun:test";
import { formatQuality, isHlsUrl, parseHlsPlaylist, probeHls } from "./stream-probe.js";
import { prepareStreams, rankStreams, streamTags } from "./resolver.js";
import type { ResolvedStream } from "./resolver.js";

const MASTER = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360
low/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720,CODECS="avc1.4d401f"
hi/index.m3u8
`;
const MEDIA = `#EXTM3U
#EXT-X-TARGETDURATION:4
#EXTINF:4.0,
seg1.ts
`;

describe("parseHlsPlaylist / formatQuality", () => {
  test("master playlist → best variant", () => {
    expect(parseHlsPlaylist(MASTER)).toEqual({ height: 720, bandwidth: 2_500_000 });
    expect(formatQuality({ height: 720, bandwidth: 2_500_000 })).toBe("720p · 2.5 Mb/s");
  });

  test("media playlist is valid but has no quality info", () => {
    expect(parseHlsPlaylist(MEDIA)).toEqual({ height: null, bandwidth: null });
    expect(formatQuality({ height: null, bandwidth: null })).toBe("");
  });

  test("HTML is not a playlist", () => {
    expect(parseHlsPlaylist("<html>offline</html>")).toBeNull();
  });

  test("isHlsUrl", () => {
    expect(isHlsUrl("https://h/x/index.m3u8?token=1")).toBe(true);
    expect(isHlsUrl("https://h/webplayer.php?t=aliez")).toBe(false);
  });
});

describe("probeHls against a local server", () => {
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/master.m3u8") return new Response(MASTER);
      if (path === "/html.m3u8") return new Response("<html></html>");
      if (path === "/slow.m3u8") return new Promise(() => {});
      return new Response("gone", { status: 404 });
    },
  });
  const base = `http://127.0.0.1:${server.port}`;
  afterAll(() => server.stop(true));

  test("ok / dead / unknown", async () => {
    expect(await probeHls(`${base}/master.m3u8`)).toEqual({
      status: "ok",
      height: 720,
      bandwidth: 2_500_000,
    });
    expect((await probeHls(`${base}/missing.m3u8`)).status).toBe("dead");
    expect((await probeHls(`${base}/html.m3u8`)).status).toBe("dead");
    expect((await probeHls(`${base}/slow.m3u8`, 200)).status).toBe("unknown");
  });

  test("prepareStreams probes, hides dead and ranks by language", async () => {
    const { streams, hiddenDead } = await prepareStreams(
      [
        {
          type: "webplayer",
          url: `${base}/missing.m3u8`,
          bitrate: null,
          provider: "A",
          language: "pl",
        },
        {
          type: "webplayer",
          url: `${base}/master.m3u8`,
          bitrate: null,
          provider: "B",
          language: "en",
        },
        {
          type: "webplayer",
          url: `${base}/master.m3u8?x`,
          bitrate: null,
          provider: "C",
          language: "pl",
        },
      ],
      { probe: true, hideDead: true, languages: ["pl", "en"] },
    );
    expect(hiddenDead).toBe(1);
    expect(streams.map((s) => s.name)).toEqual(["C (HLS)", "B (HLS)"]);
    expect(streamTags(streams[0])).toBe("🇵🇱 PL · 720p · 2.5 Mb/s");
  });

  test("everything dead → nothing hidden", async () => {
    const { streams, hiddenDead } = await prepareStreams(
      [{ type: "webplayer", url: `${base}/missing.m3u8`, bitrate: null, provider: "A" }],
      { probe: true, hideDead: true },
    );
    expect(hiddenDead).toBe(0);
    expect(streams[0].status).toBe("dead");
  });
});

describe("rankStreams", () => {
  const s = (o: Partial<ResolvedStream>): ResolvedStream => ({
    name: o.name ?? "x",
    url: "u",
    description: "",
    isExternal: false,
    kind: "hls",
    status: "unknown",
    ...o,
  });

  test("language, then alive/playable, then kind, quality, rating", () => {
    const ranked = rankStreams(
      [
        s({ name: "embed-pl", language: "pl", isExternal: true, kind: "embed" }),
        s({ name: "ace-en", language: "en", kind: "acestream" }),
        s({ name: "hls-pl-360", language: "pl", height: 360 }),
        s({ name: "hls-pl-720", language: "pl", height: 720 }),
        s({ name: "unknown-lang", language: null }),
        s({ name: "de", language: "de", rating: 100 }),
        s({ name: "hls-pl-dead", language: "pl", status: "dead", height: 1080 }),
      ],
      ["pl", "en"],
    );
    expect(ranked.map((x) => x.name)).toEqual([
      "hls-pl-720",
      "hls-pl-360",
      "embed-pl",
      "hls-pl-dead",
      "ace-en",
      "unknown-lang",
      "de",
    ]);
  });

  test("probed-alive HLS does not jump ahead of AceStream", () => {
    const ranked = rankStreams([
      s({ name: "hls", status: "ok" }),
      s({ name: "ace", kind: "acestream" }),
    ]);
    expect(ranked.map((x) => x.name)).toEqual(["ace", "hls"]);
  });

  test("rating breaks ties; equal keys keep order", () => {
    const ranked = rankStreams([
      s({ name: "a", rating: 60 }),
      s({ name: "b", rating: 95 }),
      s({ name: "c", rating: 95 }),
    ]);
    expect(ranked.map((x) => x.name)).toEqual(["b", "c", "a"]);
  });
});
