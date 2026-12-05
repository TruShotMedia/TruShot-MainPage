import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { hashTvPassword, issueTvSession, TV_SESSION_SECONDS, validTvSession, verifyTvPassword } from "./dining-room-tv-auth";
import { buildTvAgenda } from "./dining-room-tv-calendar";

describe("Dining Room TV security", () => {
  it("stores salted passwords and checks the complete password", async () => {
    const password = "Fresh sourdough 27";
    const first = await hashTvPassword(password);
    expect(first).not.toContain(password);
    expect(await hashTvPassword(password)).not.toBe(first);
    expect(await verifyTvPassword(password, first)).toBe(true);
    expect(await verifyTvPassword("Fresh sourdough 28", first)).toBe(false);
    await expect(hashTvPassword("short")).rejects.toThrow();
  });
  it("rejects expired, changed, or revoked kiosk sessions", () => {
    const now = Date.parse("2026-12-05T12:00:00+10:00");
    const session = issueTvSession("setting-key-1", now);
    expect(validTvSession(session, "setting-key-1", now)).toBe(true);
    expect(validTvSession(session, "setting-key-2", now)).toBe(false);
    expect(validTvSession(session, "setting-key-1", now + TV_SESSION_SECONDS * 1000)).toBe(false);
    expect(validTvSession("9" + session.slice(1), "setting-key-1", now)).toBe(false);
  });
  it("sorts the merged agenda, deduplicates records, and removes identifying details when requested", () => {
    const a = { id: "outlook:1", day: "2026-12-05", time: "11:00:00", title: "Private review", kind: "Outlook event", client: "Private client" };
    const b = { id: "shoot:1", day: "2026-12-05", time: "09:00:00", title: "Location shoot", kind: "Shoot", client: "Ravish Media" };
    expect(buildTvAgenda([a, b, b], true).map(item => item.title)).toEqual([b.title, a.title]);
    const hidden = buildTvAgenda([a, b], false);
    expect(hidden.map(item => item.title)).toEqual(["Shoot", "Outlook event"]);
    expect(JSON.stringify(hidden)).not.toMatch(/Private|Ravish/);
    expect(hidden[0].time).toBe("09:00");
  });
});
