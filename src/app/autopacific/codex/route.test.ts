import { beforeEach, expect, it, vi } from "vitest";
import { CODEX_CLIENT, ISSUER, opaqueToken, SCOPE } from "@/lib/autopacific-mcp/protocol";
import { SITE_URL } from "@/lib/config";
import { GET, POST } from "./route";

const mocks = vi.hoisted(() => ({ account: vi.fn(), eligible: vi.fn(), status: vi.fn(), issue: vi.fn(), revoke: vi.fn() }));
vi.mock("@/lib/autopacific-mfa", () => ({ getAutopacificAccountContext: mocks.account }));
vi.mock("@/lib/autopacific-mcp/grants", () => ({
  database: () => ({}), eligibleAccount: mocks.eligible, grantStatus: mocks.status,
  issueCode: mocks.issue, revokeGrant: mocks.revoke,
}));

const route = SITE_URL + "/autopacific/codex";
const challenge = opaqueToken();
const oauth = { client_id: CODEX_CLIENT, redirect_uri: "http://127.0.0.1:49152/callback",
  response_type: "code", code_challenge_method: "S256", code_challenge: challenge, state: "test-state", scope: SCOPE };
const body = (action: string, fields: Record<string, string> = oauth, origin = SITE_URL) => new Request(route, {
  method: "POST", headers: { origin, "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ action, ...fields }),
});
const owner = { claims: { sub: "test-account", email: "jherholdt@autopac.com.au", aal: "aal2" } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.account.mockResolvedValue(owner);
  mocks.eligible.mockResolvedValue(true);
  mocks.status.mockResolvedValue(null);
});

it("redirects to login and MFA before offering a consent form", async () => {
  const request = () => new Request(route + "?" + new URLSearchParams(oauth));
  mocks.account.mockResolvedValueOnce(null);
  const login = new URL((await GET(request())).headers.get("location")!);
  expect(login.pathname).toBe("/autopacific/login");
  expect(login.searchParams.get("next")).toContain(challenge);
  mocks.account.mockResolvedValueOnce({ claims: { ...owner.claims, aal: "aal1" } });
  const mfa = new URL((await GET(request())).headers.get("location")!);
  expect(mfa.pathname).toBe("/autopacific/security");
  const consent = await GET(request());
  expect(consent.status).toBe(200);
  expect(consent.headers.get("referrer-policy")).toBe("same-origin");
  expect(await consent.text()).toContain("Allow access");
  expect(mocks.issue).not.toHaveBeenCalled();
});

it("requires exact origin and authorized account, and returns only a short-lived code to loopback", async () => {
  expect((await POST(body("approve", oauth, "https://other.example"))).status).toBe(403);
  expect((await POST(body("approve", oauth, "null"))).status).toBe(403);
  mocks.eligible.mockResolvedValueOnce(false);
  expect((await POST(body("approve"))).status).toBe(403);
  expect(mocks.issue).not.toHaveBeenCalled();
  const issued = opaqueToken();
  mocks.issue.mockResolvedValueOnce(issued);
  const response = await POST(body("approve"));
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  const destination = new URL(response.headers.get("location")!);
  expect(destination.origin + destination.pathname).toBe(oauth.redirect_uri);
  expect(Object.fromEntries(destination.searchParams)).toEqual({ code: issued, iss: ISSUER, state: oauth.state });
  expect((await POST(body("disconnect", {}))).status).toBe(303);
  expect(mocks.revoke).toHaveBeenCalledWith({}, owner.claims.sub);
});
