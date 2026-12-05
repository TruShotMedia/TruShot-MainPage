import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  cookies: { has: vi.fn(), get: vi.fn(), set: vi.fn() },
  session: vi.fn(), settings: vi.fn(), photoList: vi.fn(), calendar: vi.fn(), rpc: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => mock.cookies }));
vi.mock("@/lib/server/dining-room-tv-store", async original => ({
  ...await original<typeof import("@/lib/server/dining-room-tv-store")>(),
  tvService: () => ({ rpc: mock.rpc }),
  readTvSettings: mock.settings, tvSession: mock.session, listTvPhotos: mock.photoList,
}));
vi.mock("@/lib/server/dining-room-tv-calendar", () => ({ readTvCalendar: mock.calendar }));
import { GET, POST } from "./route";
import { hashTvPassword } from "@/lib/server/dining-room-tv-auth";

const origin = "https://example.com";
const password = "Dinners together 2026";
const login = (value: string, from = origin) => new Request(`${origin}/dining-room-tv/data`, {
  method: "POST", headers: { origin: from, "Content-Type": "application/json" }, body: JSON.stringify({ password: value }),
});

describe("Dining Room TV data route", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mock.cookies.has.mockReturnValue(false);
    mock.session.mockResolvedValue(false);
    mock.settings.mockResolvedValue({ enabled: true, password_hash: await hashTvPassword(password), session_key: "key", slides: ["agenda", "photos"], slide_seconds: 25 });
    mock.rpc.mockResolvedValue({ data: true, error: null });
  });
  it("never queries calendar or photos without an active session", async () => {
    expect((await GET()).status).toBe(401);
    expect(mock.settings).not.toHaveBeenCalled();
    mock.cookies.has.mockReturnValue(true);
    expect((await GET()).status).toBe(401);
    expect(mock.calendar).not.toHaveBeenCalled();
    expect(mock.photoList).not.toHaveBeenCalled();
  });
  it("requires same origin, enforces the attempt budget, and only sets a cookie for a correct password", async () => {
    expect((await POST(login(password, "https://other.example"))).status).toBe(403);
    expect(mock.rpc).not.toHaveBeenCalled();
    expect((await POST(login("An incorrect password"))).status).toBe(401);
    expect(mock.cookies.set).not.toHaveBeenCalled();
    mock.rpc.mockResolvedValueOnce({ data: false, error: null });
    expect((await POST(login(password))).status).toBe(429);
    expect(mock.cookies.set).not.toHaveBeenCalled();
    expect((await POST(login(password))).status).toBe(200);
    expect(mock.cookies.set).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.objectContaining({ httpOnly: true, sameSite: "strict", path: "/dining-room-tv" }));
  });
  it("returns the display projection without admin photo labels or secret settings", async () => {
    mock.cookies.has.mockReturnValue(true);
    mock.cookies.get.mockReturnValue({ value: "9999999999.mock.signature" });
    mock.session.mockResolvedValue(true);
    mock.photoList.mockResolvedValue([{ id: "photo", label: "Private name", enabled: true, width: 3200, height: 2000 }]);
    mock.calendar.mockResolvedValue({ today: "2026-12-05", bookings: [] });
    const response = await GET();
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const result = await response.json();
    expect(result.photos).toEqual([{ id: "photo", width: 3200, height: 2000 }]);
    expect(result).not.toHaveProperty("password_hash");
    expect(result).not.toHaveProperty("session_key");
  });
});
