import { describe, expect, it } from "vitest";
import { getOvernightWindow } from "./overnight";

const brisbane = (day: string, time: string) => new Date(`${day}T${time}+10:00`);

describe("Dining Room TV overnight schedule", () => {
  it("starts at 10 pm Brisbane time and carries the next sunrise through midnight", () => {
    expect(getOvernightWindow(brisbane("2026-12-04", "21:59:59"))).toBeNull();
    const sunrise = brisbane("2026-12-05", "04:45:00");
    expect(getOvernightWindow(brisbane("2026-12-04", "22:00:00"))).toEqual({ sunrise });
    expect(getOvernightWindow(brisbane("2026-12-05", "00:00:00"))).toEqual({ sunrise });
    expect(getOvernightWindow(brisbane("2026-12-05", "04:44:59"))).toEqual({ sunrise });
    expect(getOvernightWindow(sunrise)).toBeNull();
  });

  it("follows the seasonal sunrise instead of a fixed morning cutoff", () => {
    const winter = getOvernightWindow(brisbane("2026-06-21", "05:00:00"))!;
    // U.S. Naval Observatory reference for Brisbane City coordinates: 06:38 AEST.
    expect(Math.abs(winter.sunrise.getTime() - brisbane("2026-06-21", "06:38:00").getTime())).toBeLessThanOrEqual(60_000);
    expect(getOvernightWindow(new Date(winter.sunrise.getTime() - 1))).toEqual(winter);
    expect(getOvernightWindow(winter.sunrise)).toBeNull();
    expect(getOvernightWindow(brisbane("2026-06-21", "12:00:00"))).toBeNull();
  });

  it("calculates the new day's sunrise across year rollover", () => {
    const before = getOvernightWindow(brisbane("2026-12-31", "23:59:59"));
    expect(before?.sunrise).toEqual(brisbane("2027-01-01", "04:56:00"));
    expect(getOvernightWindow(brisbane("2027-01-01", "00:00:00"))).toEqual(before);
  });
});
