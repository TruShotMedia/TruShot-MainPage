// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { NowPlaying } from "./now-playing";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it("renders no pill while waiting, shows active music, then hides and cancels polling", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const track = { title: "Fixture track", artist: "Fixture artist", url: "https://open.spotify.com/track/abc", cover: null };
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ track: null, pollAfterSeconds: 60 }))
    .mockResolvedValueOnce(Response.json({ track, pollAfterSeconds: 15 }))
    .mockResolvedValueOnce(Response.json({ track: null, pollAfterSeconds: 60 }));
  vi.stubGlobal("fetch", fetcher);
  const el = document.createElement("div");
  const root = createRoot(el);
  try {
    await act(async () => root.render(<NowPlaying />));
    expect(el.querySelector("a")).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(el.querySelector("a")?.getAttribute("href")).toBe(track.url);
    expect(el.textContent).toContain("Fixture track");
    await act(async () => vi.advanceTimersByTimeAsync(15_000));
    expect(el.querySelector("a")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(3);
  } finally { await act(async () => root.unmount()); }
  await vi.advanceTimersByTimeAsync(120_000);
  expect(fetcher).toHaveBeenCalledTimes(3);
});
