import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  hasCookie: vi.fn(), session: vi.fn(), settings: vi.fn(), spotify: vi.fn(), configured: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ has: mock.hasCookie }) }));
vi.mock("@/lib/server/dining-room-tv-store", async original => ({
  ...await original<typeof import("@/lib/server/dining-room-tv-store")>(),
  tvService: () => ({}), readTvSettings: mock.settings, tvSession: mock.session,
}));
vi.mock("@/lib/server/dining-room-tv-spotify", () => ({
  tvSpotifyEnabled: mock.configured, readTvSpotify: mock.spotify,
}));
import { GET } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  mock.hasCookie.mockReturnValue(false);
  mock.session.mockResolvedValue(false);
  mock.configured.mockReturnValue(true);
});

it("does not touch Spotify before validating the password-protected TV session", async () => {
  expect((await GET()).status).toBe(401);
  expect(mock.settings).not.toHaveBeenCalled();
  mock.hasCookie.mockReturnValue(true);
  expect((await GET()).status).toBe(401);
  expect(mock.spotify).not.toHaveBeenCalled();
});

it("stops polling if not configured and keeps playback responses out of shared caches", async () => {
  mock.hasCookie.mockReturnValue(true);
  mock.session.mockResolvedValue(true);
  mock.configured.mockReturnValue(false);
  expect(await (await GET()).json()).toEqual({ track: null, pollAfterSeconds: null });
  expect(mock.spotify).not.toHaveBeenCalled();
  mock.configured.mockReturnValue(true);
  mock.spotify.mockResolvedValue({ track: null, pollAfterSeconds: 60 });
  const response = await GET();
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ track: null, pollAfterSeconds: 60 });
});
