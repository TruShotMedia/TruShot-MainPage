import { beforeEach, describe, expect, it, vi } from "vitest";
import { TV_DEFAULTS } from "@/lib/dining-room-tv";

const mock = vi.hoisted(() => ({ owner: vi.fn(), settings: vi.fn(), save: vi.fn(), password: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/dining-room-tv-store", async original => ({
  ...await original<typeof import("@/lib/server/dining-room-tv-store")>(),
  tvService: () => ({}),
  tvOwner: mock.owner, readTvSettings: mock.settings, writeTvSettings: mock.save, writeTvPassword: mock.password,
}));
import { POST } from "./route";

const send = (body: unknown) => POST(new Request("https://example.test/api/admin/dining-room-tv", {
  method: "POST", headers: { origin: "https://example.test", "Content-Type": "application/json" }, body: JSON.stringify(body),
}));

describe("Dining Room TV password actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.owner.mockResolvedValue(true);
    mock.settings.mockResolvedValue({ password_hash: "existing" });
    mock.save.mockResolvedValue(true);
  });

  it("cannot change the password on ordinary saves, including a legacy autofilled field", async () => {
    const preferences = { ...TV_DEFAULTS, enabled: true, seconds: 35 };
    const response = await send({ preferences, password: "autofilled password" });
    expect(await response.json()).toEqual({ ok: true, hasPassword: true });
    expect(mock.save).toHaveBeenCalledExactlyOnceWith(expect.anything(), preferences);
    expect(mock.password).not.toHaveBeenCalled();
  });

  it("requires a saved password before enabling the display", async () => {
    mock.settings.mockResolvedValue(null);
    expect((await send({ preferences: { ...TV_DEFAULTS, enabled: true } })).status).toBe(400);
    expect(mock.save).not.toHaveBeenCalled();
  });

  it("changes a password only with its separate, owner-only action", async () => {
    const password = "a real new password";
    expect((await send({ action: "set-password", password: "short" })).status).toBe(400);
    mock.owner.mockResolvedValueOnce(false);
    expect((await send({ action: "set-password", password })).status).toBe(403);
    expect(mock.password).not.toHaveBeenCalled();
    expect((await send({ action: "set-password", password })).status).toBe(200);
    expect(mock.password).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.stringMatching(/^s1:/));
    expect(mock.save).not.toHaveBeenCalled();
  });
});
