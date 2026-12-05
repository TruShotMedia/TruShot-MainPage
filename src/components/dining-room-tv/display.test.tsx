// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { TvSnapshot } from "@/lib/dining-room-tv";
import { DiningRoomDisplay } from "./display";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it("decodes the next slide while it is hidden and reveals the same mounted image", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T12:00:00+10:00"));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const decode = vi.fn<HTMLImageElement["decode"]>().mockResolvedValue(undefined);
  Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: decode });
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => "blob:prepared-photo"),
    revokeObjectURL: vi.fn(),
  }));
  const snapshot: TvSnapshot = {
    slides: ["clock", "photos"], seconds: 120, today: "2026-12-05", bookings: [], calendarUnavailable: false,
    photos: [{ id: "ready-photo", width: 1920, height: 1080 }],
  };
  const fetchPhoto = vi.fn(async (path: string) => path.endsWith("/data") ? Response.json(snapshot)
    : new Response("jpeg", { headers: { "Content-Type": "image/jpeg" } }));
  vi.stubGlobal("fetch", fetchPhoto);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<DiningRoomDisplay />); });
    const pending = container.querySelector<HTMLDivElement>('[data-slide-active="false"]');
    expect(pending?.getAttribute("data-slide")).toBe("photos");
    expect(pending?.getAttribute("aria-hidden")).toBe("true");
    expect(pending?.hasAttribute("inert")).toBe(true);
    await act(async () => { await vi.waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledOnce()); });
    const image = pending?.querySelector("img");
    expect(image?.getAttribute("src")).toBe("blob:prepared-photo");
    expect(decode.mock.contexts).toContain(image);

    await act(async () => { container.querySelector<HTMLButtonElement>('[aria-label="Next slide"]')!.click(); });
    expect(container.querySelector('[data-slide-active="true"]')).toBe(pending);
    expect(container.querySelector('[data-slide-active="true"] img')).toBe(image);
    expect(pending?.hasAttribute("inert")).toBe(false);
    expect(fetchPhoto.mock.calls.filter(([path]) => path.includes("/photo/"))).toHaveLength(1);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
    Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
  }
});

it("swaps the unlocked display at 10 pm, suspends Spotify, and resumes its slide at sunrise", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-04T21:59:50+10:00"));
  const snapshot: TvSnapshot = {
    slides: ["clock", "agenda"], seconds: 25, today: "2026-12-04", bookings: [],
    calendarUnavailable: false, photos: [], spotifyEnabled: true,
  };
  const fetcher = vi.fn(async (path: string) => path.endsWith("/now-playing")
    ? Response.json({ track: null, pollAfterSeconds: 60 })
    : Response.json(snapshot));
  vi.stubGlobal("fetch", fetcher);
  const container = document.createElement("div");
  const root = createRoot(container);
  const spotifyCalls = () => fetcher.mock.calls.filter(([path]) => path.endsWith("/now-playing")).length;
  try {
    await act(async () => { root.render(<DiningRoomDisplay />); });
    expect(container.querySelector("main")?.dataset.view).toBe("clock");
    expect(spotifyCalls()).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(container.querySelector("main")?.dataset.view).toBe("eufy");
    const frame = container.querySelector("iframe[title='Eufy night dashboard']");
    expect(frame?.getAttribute("sandbox")).toBe("allow-scripts");
    const source = frame?.getAttribute("srcdoc") ?? "";
    const screen = new DOMParser().parseFromString(source, "text/html");
    expect(screen.querySelector(".brand")?.textContent).toBe("Eufy");
    expect(screen.body.textContent).toContain("Armed · Away");
    expect([...screen.querySelectorAll(".widget .w-title")].map((title) => title.textContent))
      .toEqual(["Zones", "System", "Activity"]);
    expect(screen.querySelector(".col-activity .w-title")?.textContent).toBe("Activity");
    expect(screen.querySelector(".cams, .cam")).toBeNull();
    expect(screen.querySelector(".orb[aria-hidden='true'] .sweep svg")).not.toBeNull();
    expect(screen.querySelector("svg#spark")).not.toBeNull();
    expect(screen.querySelector("canvas, .mb-r [data-i^='lock'], .orb button, .orb [tabindex]")).toBeNull();
    expect(screen.body.textContent).not.toMatch(/simulation|passcode|click to disarm/i);
    expect(screen.querySelector("button")?.getAttribute("aria-label")).toBe("Toggle full screen");
    expect(screen.querySelectorAll("button")).toHaveLength(1);
    expect(container.querySelector('input[type="password"]')).toBeNull();
    expect(container.querySelector("[data-slide]")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(70_000); });
    expect(spotifyCalls()).toBe(1);
    vi.setSystemTime(new Date("2026-12-05T04:44:50+10:00"));
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(container.querySelector("main")?.dataset.view).toBe("clock");
    expect(spotifyCalls()).toBe(2);
  } finally { await act(async () => { root.unmount(); }); }
});

it("still requires the Dining Room TV password in a new overnight session", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T01:00:00+10:00"));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 401 })));
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<DiningRoomDisplay />); });
    expect(container.querySelector('input[type="password"]')).not.toBeNull();
    expect(container.querySelector('[data-view="eufy"]')).toBeNull();
  } finally { await act(async () => { root.unmount(); }); }
});
