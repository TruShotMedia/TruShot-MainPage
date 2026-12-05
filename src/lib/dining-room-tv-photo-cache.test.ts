import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiningRoomTvPhotoCache } from "./dining-room-tv-photo-cache";
import { TV_MAX_IMAGE_BYTES } from "./dining-room-tv";

const jpeg = (size = 1) => new Response(new Blob([new Uint8Array(size)], { type: "image/jpeg" }));

describe("Dining Room TV's private photo cache", () => {
  let downloaded: ReturnType<typeof vi.fn>;
  let active: Set<string>;

  beforeEach(() => {
    downloaded = vi.fn(async () => jpeg());
    vi.stubGlobal("fetch", downloaded);
    active = new Set();
    let id = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      const url = `blob:tv-${id++}`;
      active.add(url);
      return url;
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(url => { active.delete(url); });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("reuses warmed photos, deduplicates simultaneous fetches, and never writes to disk", async () => {
    const cache = new DiningRoomTvPhotoCache();
    cache.keep(["current", "next", "previous"]);
    const current = cache.load("current");
    expect(cache.load("current")).toBe(current);
    await current;
    await cache.load("current");
    expect(downloaded).toHaveBeenCalledExactlyOnceWith("/dining-room-tv/photo/current", {
      cache: "no-store", signal: expect.any(AbortSignal),
    });
    expect(cache.read("current")).toBe("blob:tv-0");
    cache.clear();
    expect(active.size).toBe(0);
  });

  it("stays at three or fewer object URLs over many rotations, and clears all on lock", async () => {
    const cache = new DiningRoomTvPhotoCache();
    const max = 60;
    for (let index = 0; index < max * 4; index++) {
      const now = String(index % max), next = String((index + 1) % max), prev = String((index + max - 1) % max);
      cache.keep([now, next, prev, "outside-window"]);
      await Promise.all([cache.load(now), cache.load(next), cache.load(prev), cache.load("outside-window")]);
      expect(active.size).toBeLessThanOrEqual(3);
      expect(cache.read("outside-window")).toBeUndefined();
    }
    cache.clear();
    expect(active.size).toBe(0);
  });

  it("cancels evicted requests and ignores a response that still arrives after lock", async () => {
    let finish!: (response: Response) => void;
    downloaded.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const cache = new DiningRoomTvPhotoCache();
    cache.keep(["old", "next"]);
    const loading = cache.load("old");
    await Promise.resolve();
    const { signal } = downloaded.mock.calls[0][1];
    cache.clear();
    expect(signal.aborted).toBe(true);
    finish(jpeg());
    await loading;
    expect(active.size).toBe(0);
    expect(cache.read("old")).toBeUndefined();
  });

  it("does not retain oversized or non-photo responses and can retry unavailable images", async () => {
    const cache = new DiningRoomTvPhotoCache();
    cache.keep(["photo"]);
    downloaded.mockResolvedValueOnce(jpeg(TV_MAX_IMAGE_BYTES + 1)).mockResolvedValueOnce(Response.json({ error: "no" }));
    await cache.load("photo");
    await cache.load("photo");
    expect(cache.read("photo")).toBeNull();
    expect(active.size).toBe(0);
    await cache.load("photo");
    expect(cache.read("photo")).toBe("blob:tv-0");
    cache.clear();
  });
});
