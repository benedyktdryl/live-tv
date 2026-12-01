import { describe, expect, test } from "bun:test";
import { absoluteUrl, livetvConnector, parseStreamLinksFromHtml } from "./connectors/livetv.js";
import { aceEngineBase, aceStreamUrl, resolveStreams, resolveStreamsAsync } from "./resolver.js";
import { resolveEmbedStream } from "./embed-resolver.js";
import type { StreamLink } from "./types.js";

// ─── Unit: stream link HTML parsing ──────────────────────────────────────────
// These run without network access and catch HTML selector regressions.

describe("absoluteUrl", () => {
  test("keeps absolute http(s) URLs", () => {
    expect(absoluteUrl("https://cdn.livetv881.me/webplayer2.php?t=ifr")).toBe(
      "https://cdn.livetv881.me/webplayer2.php?t=ifr",
    );
  });

  test("prefixes protocol-relative URLs", () => {
    expect(absoluteUrl("//cdn.livetv881.me/webplayer2.php?t=alieztv&c=1")).toBe(
      "https://cdn.livetv881.me/webplayer2.php?t=alieztv&c=1",
    );
  });

  test("resolves root-relative webplayer.php against livetv origin", () => {
    expect(
      absoluteUrl("/webplayer.php?t=ifr&c=3072972&lang=en&eid=399915076&lid=3072972&ci=265&si=1"),
    ).toBe(
      "https://livetv.sx/webplayer.php?t=ifr&c=3072972&lang=en&eid=399915076&lid=3072972&ci=265&si=1",
    );
  });
});

describe("stream link parsing", () => {
  test("extracts acestream link with bitrate", () => {
    const html = `
      <table class="lnktbj">
        <tr>
          <td></td>
          <td class="bitrate">8000kbps</td>
          <td><a href="acestream://a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2">Watch</a></td>
        </tr>
      </table>`;
    const streams = parseStreamLinksFromHtml(html);
    expect(streams).toHaveLength(1);
    expect(streams[0].type).toBe("acestream");
    expect(streams[0].url).toBe("acestream://a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2");
    expect(streams[0].bitrate).toBe("8000kbps");
  });

  test("extracts youtube link", () => {
    const html = `
      <table class="lnktbj">
        <tr>
          <td></td><td></td>
          <td><a href="//webplayer.php?t=youtub&c=dQw4w9WgXcQ&lang=en">YouTube</a></td>
        </tr>
      </table>`;
    const streams = parseStreamLinksFromHtml(html);
    expect(streams).toHaveLength(1);
    expect(streams[0].type).toBe("youtube");
    expect(streams[0].url).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  });

  test("extracts webplayer link", () => {
    const html = `
      <table class="lnktbj">
        <tr>
          <td></td>
          <td class="bitrate">2700kbps</td>
          <td><a href="//livetv.sx/webplayer.php?t=alieztv&c=ch1&lang=en">Aliez</a></td>
        </tr>
      </table>`;
    const streams = parseStreamLinksFromHtml(html);
    expect(streams).toHaveLength(1);
    expect(streams[0].type).toBe("webplayer");
    expect(streams[0].url).toBe("https://livetv.sx/webplayer.php?t=alieztv&c=ch1&lang=en");
    expect(streams[0].bitrate).toBe("2700kbps");
  });

  test("resolves root-relative /webplayer.php iframe links", () => {
    const html = `
      <table class="lnktbj">
        <tr>
          <td></td>
          <td></td>
          <td><a href="/webplayer.php?t=ifr&c=3072972&lang=en&eid=399915076&lid=3072972&ci=265&si=1">Play</a></td>
        </tr>
      </table>`;
    const streams = parseStreamLinksFromHtml(html);
    expect(streams).toHaveLength(1);
    expect(streams[0].type).toBe("webplayer");
    expect(streams[0].url).toBe(
      "https://livetv.sx/webplayer.php?t=ifr&c=3072972&lang=en&eid=399915076&lid=3072972&ci=265&si=1",
    );
    expect(streams[0].url).not.toMatch(/^https:\/[^/]/);
  });

  test("skips empty / bare-slash hrefs", () => {
    const html = `
      <table class="lnktbj">
        <tr><td></td><td></td><td><a href="/">Empty</a></td></tr>
      </table>`;
    const streams = parseStreamLinksFromHtml(html);
    expect(streams).toHaveLength(0);
  });
});

// ─── Unit: resolver ───────────────────────────────────────────────────────────

describe("resolver", () => {
  test("acestream link produces two stream options", () => {
    const links: StreamLink[] = [
      {
        type: "acestream",
        url: "acestream://deadbeef".padEnd(50, "0").slice(0, 50),
        bitrate: "5000kbps",
        provider: "AceStream",
      },
    ];
    const resolved = resolveStreams(links);
    expect(resolved.length).toBeGreaterThanOrEqual(2);
    expect(resolved.some((s) => s.url.startsWith("acestream://"))).toBe(true);
    expect(resolved.some((s) => s.url.includes("6878"))).toBe(true);
  });

  test("engine stream URL uses ACE_PUBLIC_URL, health check keeps ACE_ENGINE_HOST", () => {
    const saved = { host: process.env.ACE_ENGINE_HOST, pub: process.env.ACE_PUBLIC_URL };
    try {
      process.env.ACE_ENGINE_HOST = "acestream";
      process.env.ACE_PUBLIC_URL = "http://192.168.1.20:6878/";
      expect(aceEngineBase()).toBe("http://acestream:6878");
      expect(aceStreamUrl("abc")).toBe("http://192.168.1.20:6878/ace/getstream?content_id=abc");
      const resolved = resolveStreams([
        { type: "acestream", url: "acestream://abc", bitrate: null, provider: "AceStream" },
      ]);
      expect(resolved.some((s) => s.url.startsWith("http://192.168.1.20:6878/"))).toBe(true);
      expect(resolved.some((s) => s.url.includes("acestream:6878"))).toBe(false);

      delete process.env.ACE_PUBLIC_URL;
      expect(aceStreamUrl("abc")).toBe("http://acestream:6878/ace/getstream?content_id=abc");
    } finally {
      for (const [key, value] of [
        ["ACE_ENGINE_HOST", saved.host],
        ["ACE_PUBLIC_URL", saved.pub],
      ] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  test("acestream links are sorted before webplayer links", () => {
    const links: StreamLink[] = [
      { type: "webplayer", url: "https://example.com/web", bitrate: null, provider: "Web" },
      {
        type: "acestream",
        url: "acestream://abc123".padEnd(50, "0").slice(0, 50),
        bitrate: "3000kbps",
        provider: "AceStream",
      },
    ];
    const resolved = resolveStreams(links);
    expect(
      resolved[0].url.startsWith("acestream://") || resolved[0].url.includes("localhost"),
    ).toBe(true);
  });

  test("youtube link passes through as-is", () => {
    const links: StreamLink[] = [
      {
        type: "youtube",
        url: "https://www.youtube.com/watch?v=abc123defgh",
        bitrate: null,
        provider: "YouTube",
      },
    ];
    const resolved = resolveStreams(links);
    expect(resolved).toHaveLength(1);
    expect(resolved[0].url).toBe("https://www.youtube.com/watch?v=abc123defgh");
    expect(resolved[0].isExternal).toBe(false);
  });

  test("webplayer link is marked isExternal and sorted last", () => {
    const links: StreamLink[] = [
      {
        type: "webplayer",
        url: "https://livetv.sx/webplayer.php?t=alieztv",
        bitrate: null,
        provider: "Aliez",
      },
      {
        type: "acestream",
        url: "acestream://aabb".padEnd(50, "0").slice(0, 50),
        bitrate: "3000kbps",
        provider: "AceStream",
      },
    ];
    const resolved = resolveStreams(links);
    const external = resolved.filter((s) => s.isExternal);
    const direct = resolved.filter((s) => !s.isExternal);
    expect(external.length).toBeGreaterThanOrEqual(1);
    expect(external[0].url).toContain("alieztv");
    // AceStream streams must come before web embeds
    expect(resolved.indexOf(direct[0])).toBeLessThan(resolved.indexOf(external[0]));
  });
});

// ─── Unit: embed resolver ────────────────────────────────────────────────────

describe("embed resolver", () => {
  test("resolveEmbedStream handles null for unknown/offline channel gracefully", async () => {
    // Channel 999999 almost certainly doesn't exist → should return null, not throw
    const result = await resolveEmbedStream(
      "https://cdn.livetv881.me/webplayer2.php?t=alieztv&c=999999&lang=en",
    );
    // Either null (offline/missing) or a valid https:// m3u8 URL
    if (result !== null) {
      expect(result).toMatch(/^https:\/\/.+\.m3u8/);
    }
  }, 10_000);

  test("resolveEmbedStream returns null for unknown provider", async () => {
    const result = await resolveEmbedStream(
      "https://cdn.livetv881.me/webplayer2.php?t=unknownprovider999&c=1&lang=en",
    );
    expect(result).toBeNull();
  }, 10_000);

  test("resolveStreamsAsync enriches alieztv web embed with HLS when online", async () => {
    const links: StreamLink[] = [
      {
        type: "webplayer",
        url: "https://cdn.livetv881.me/webplayer2.php?t=alieztv&c=1&lang=en",
        bitrate: null,
        provider: "Aliez",
      },
    ];
    const resolved = await resolveStreamsAsync(links);
    expect(resolved).toHaveLength(1);
    // If channel 1 is live, isExternal becomes false; if offline, stays true
    if (!resolved[0].isExternal) {
      expect(resolved[0].url).toMatch(/^https:\/\/.+\.m3u8/);
      expect(resolved[0].name).toContain("HLS");
    } else {
      expect(resolved[0].isExternal).toBe(true);
    }
  }, 15_000);
});

// ─── Integration: smoke test (requires network) ───────────────────────────────
// Catches HTML structure changes on livetv.sx before you notice at watch time.
// Run with: bun test --timeout 30000
// Release workflow sets SKIP_LIVETV_INTEGRATION=1 (livetv.sx often blocks GitHub Actions egress).

if (process.env.SKIP_LIVETV_INTEGRATION !== "1") {
  describe("livetv.sx integration", () => {
    test("fetchEvents returns a non-empty list with expected shape", async () => {
      const events = await livetvConnector.listEvents();

      expect(events.length).toBeGreaterThan(0);

      const first = events[0];
      expect(first).toHaveProperty("id");
      expect(first).toHaveProperty("name");
      expect(first).toHaveProperty("sport");
      expect(first).toHaveProperty("time");
      expect(first).toHaveProperty("isLive");
      expect(first).toHaveProperty("url");

      expect(first.id).toMatch(/^livetv:\d+$/);
      expect(first.source).toBe("livetv");
      expect(first.name.length).toBeGreaterThan(0);
      expect(first.url).toContain("eventinfo");

      console.log(`  ✓ Got ${events.length} events, ${events.filter((e) => e.isLive).length} live`);
    }, 30_000);
  });
}
