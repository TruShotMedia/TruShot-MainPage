import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { TV_DEFAULTS } from "@/lib/dining-room-tv";
import { issueTvSession, validTvSession } from "./dining-room-tv-auth";
import { writeTvPassword, writeTvSettings } from "./dining-room-tv-store";

vi.mock("server-only", () => ({}));

function mockStore(initial?: { password_hash: string | null; session_key: string; enabled: boolean }) {
  let row: Record<string, unknown> | undefined = initial;
  const calls: { method?: string; columns: Record<string, unknown> }[] = [];
  const service = createClient("https://tv-db.example.test", "fake-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (_url, request) => {
        const columns = JSON.parse(String(request?.body));
        calls.push({ method: request?.method, columns });
        if (request?.method === "POST") row = { enabled: false, password_hash: null, session_key: "default-key", ...columns };
        if (request?.method === "PATCH" && row) row = { ...row, ...columns };
        const data = row ? { password_hash: row.password_hash } : null;
        // maybeSingle on a write accepts the Data API's returned array.
        return Response.json(request?.method === "POST" ? data : data ? [data] : []);
      },
    },
  });
  return { service, calls, read: () => row };
}

describe("Dining Room TV settings persistence", () => {
  it("updates only preferences and preserves both the credential and active TV session", async () => {
    const store = mockStore({ password_hash: "existing-hash", session_key: "existing-key", enabled: true });
    const session = issueTvSession("existing-key");
    for (const seconds of [35, 55]) {
      await expect(writeTvSettings(store.service, { ...TV_DEFAULTS, enabled: true, seconds })).resolves.toBe(true);
      expect(store.read()?.password_hash).toBe("existing-hash");
      expect(validTvSession(session, String(store.read()?.session_key))).toBe(true);
    }
    expect(store.calls.map(call => call.method)).toEqual(["PATCH", "PATCH"]);
    expect(store.calls.every(call => !("password_hash" in call.columns) && !("session_key" in call.columns))).toBe(true);
    expect(store.read()?.slide_seconds).toBe(55);
  });

  it("can create the first password, keep it through a pause, and revoke sessions upon changing it", async () => {
    const store = mockStore();
    await expect(writeTvPassword(store.service, "first-hash")).resolves.toBe(true);
    expect(store.calls.map(call => call.method)).toEqual(["PATCH", "POST"]);
    expect(store.read()?.enabled).toBe(false);
    await writeTvSettings(store.service, { ...TV_DEFAULTS, enabled: true, seconds: 45 });
    const firstSession = issueTvSession(String(store.read()?.session_key));
    await writeTvSettings(store.service, { ...TV_DEFAULTS, enabled: false, seconds: 45 });
    expect(store.read()?.password_hash).toBe("first-hash");
    expect(validTvSession(firstSession, String(store.read()?.session_key))).toBe(false);
    await writeTvSettings(store.service, { ...TV_DEFAULTS, enabled: true, seconds: 45 });
    const nextSession = issueTvSession(String(store.read()?.session_key));
    await writeTvPassword(store.service, "new-hash");
    expect(store.read()).toMatchObject({ enabled: true, slide_seconds: 45, password_hash: "new-hash", attempts: 0 });
    expect(validTvSession(nextSession, String(store.read()?.session_key))).toBe(false);
  });
});
