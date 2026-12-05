import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const playable = {
  is_playing: true,
  device: { is_private_session: false },
  item: {
    type: "track", name: "Example song",
    artists: [{ name: "Example artist" }],
    external_urls: { spotify: "https://open.spotify.com/track/Example123" },
    album: { images: [{ url: "https://i.scdn.co/image/abc123" }] },
  },
};
const projected = {
  title: "Example song", artist: "Example artist", url: "https://open.spotify.com/track/Example123",
  cover: "https://i.scdn.co/image/abc123",
};
const token = () => Response.json({ access_token: "mock-access", expires_in: 3600 });

describe("TV Spotify playback", () => {
  beforeEach(() => { vi.resetModules(); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  function setCredentials() {
    vi.stubEnv("TV_SPOTIFY_CLIENT_ID", "mock-id");
    vi.stubEnv("TV_SPOTIFY_CLIENT_SECRET", "mock-secret");
    vi.stubEnv("TV_SPOTIFY_REFRESH_TOKEN", "mock-refresh");
  }

  it("does not contact Spotify when setup is incomplete", async () => {
    setCredentials();
    vi.stubEnv("TV_SPOTIFY_REFRESH_TOKEN", "");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const { readTvSpotify, tvSpotifyEnabled } = await import("./dining-room-tv-spotify");
    expect(tvSpotifyEnabled()).toBe(false);
    expect(await readTvSpotify()).toEqual({ track: null, pollAfterSeconds: null });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("shows only playing music from non-private Spotify sessions, with a real Spotify track link", async () => {
    const { readPlayingTrack } = await import("./dining-room-tv-spotify");
    expect(readPlayingTrack(playable)).toEqual(projected);
    expect(readPlayingTrack({ ...playable, is_playing: false })).toBeNull();
    expect(readPlayingTrack({ ...playable, device: { is_private_session: true } })).toBeNull();
    expect(readPlayingTrack({ ...playable, device: {} })).toBeNull();
    expect(readPlayingTrack({ ...playable, item: { ...playable.item, type: "episode" } })).toBeNull();
    expect(readPlayingTrack({ ...playable, item: { ...playable.item, is_local: true } })).toBeNull();
    expect(readPlayingTrack({ ...playable, item: { ...playable.item, external_urls: { spotify: "https://example.com/track/abc" } } })).toBeNull();
    expect(readPlayingTrack({ ...playable, item: { ...playable.item, album: { images: [{ url: "https://example.com/not-spotify" }] } } })?.cover).toBeNull();
  });

  it("coalesces checks and reuses the access token; the next paused check drops the old track", async () => {
    setCredentials();
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(Response.json(playable))
      .mockResolvedValueOnce(Response.json({ ...playable, is_playing: false }));
    vi.stubGlobal("fetch", fetcher);
    const { readTvSpotify } = await import("./dining-room-tv-spotify");
    const expected = { track: projected, pollAfterSeconds: 15 };
    expect(await Promise.all([readTvSpotify(), readTvSpotify()])).toEqual([expected, expected]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1][0]).toBe("https://api.spotify.com/v1/me/player");
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await readTvSpotify()).toEqual({ track: null, pollAfterSeconds: 60 });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("holds the quota backoff even when several TVs are requesting status", async () => {
    setCredentials();
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(Response.json({ error: { reason: "QUOTA_EXCEEDED" } }, { status: 429 }))
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetcher);
    const { readTvSpotify } = await import("./dining-room-tv-spotify");
    const expected = { track: null, pollAfterSeconds: 3600 };
    expect(await readTvSpotify()).toEqual(expected);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await readTvSpotify()).toEqual(expected);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3_540_000);
    expect(await readTvSpotify()).toEqual({ track: null, pollAfterSeconds: 60 });
  });
});
