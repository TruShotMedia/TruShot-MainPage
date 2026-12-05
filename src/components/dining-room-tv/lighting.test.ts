import { describe, expect, it } from "vitest";
import { getTvLighting } from "./lighting";

// Local constructor: the schedule must not depend on a UTC offset or Brisbane time.
const at = (hour: number, minute = 0, second = 0) => getTvLighting(new Date(2026, 11, 5, hour, minute, second));
const nightDim = 0.38;

describe("Dining Room TV lighting", () => {
  it.each([21, 22, 23, 0, 1, 2, 3, 4])("holds the dark theme and max dim at %i:00", hour => {
    expect(at(hour)).toEqual({ theme: "dark", dim: nightDim });
  });

  it("keeps the daytime theme undimmed between the ramps", () => {
    for (const hour of [6, 12, 16]) expect(at(hour)).toEqual({ theme: "light", dim: 0 });
  });

  it("switches to dark mode at 5 pm without dimming early", () => {
    expect(at(16, 59, 59)).toEqual({ theme: "light", dim: 0 });
    for (const hour of [17, 18, 19, 20]) expect(at(hour)).toEqual({ theme: "dark", dim: 0 });
  });

  it("eases into night dimming during the hour before 9 pm", () => {
    expect(at(20, 15).dim).toBeGreaterThan(0);
    expect(at(20, 15).dim).toBeLessThan(nightDim / 4);
    expect(at(20, 30)).toEqual({ theme: "dark", dim: nightDim / 2 });
    expect(at(20, 45).dim).toBeGreaterThan(nightDim * 0.75);
    expect(at(20, 59, 59).dim).toBeCloseTo(at(21).dim, 5);
  });

  it("brightens gradually from 5 to 6 am without a jump in dimming", () => {
    expect(at(4, 59, 59)).toEqual({ theme: "dark", dim: nightDim });
    expect(at(5)).toEqual({ theme: "light", dim: nightDim });
    expect(at(5, 15).dim).toBeCloseTo(at(20, 45).dim, 10);
    expect(at(5, 30)).toEqual({ theme: "light", dim: nightDim / 2 });
    expect(at(5, 59, 59).dim).toBeCloseTo(at(6).dim, 5);
  });
});
