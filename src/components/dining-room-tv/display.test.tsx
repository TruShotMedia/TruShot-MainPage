// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { TvSnapshot } from "@/lib/dining-room-tv";
import { DiningRoomDisplay } from "./display";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("decodes the next slide while it is hidden and reveals the same mounted image", async () => {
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
