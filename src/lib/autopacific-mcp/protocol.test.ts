import { describe, expect, it } from "vitest";
import { authorizeReturn, authorizeSchema, callback, CODEX_CLIENT, exchangeSchema, ISSUER, opaqueToken,
  parameters, pkceHash, readBody, RESOURCE, SCOPE } from "./protocol";
import { autopacificMfaDestination, autopacificMfaPath, safeAutopacificPath } from "@/lib/autopacific-access";

const verifier = "l".repeat(64);
const params = {
  client_id: CODEX_CLIENT, redirect_uri: "http://127.0.0.1:49152/callback", response_type: "code" as const,
  code_challenge: pkceHash(verifier), code_challenge_method: "S256" as const, state: "opaque-codex-state",
  resource: RESOURCE, scope: SCOPE + " offline_access",
};

describe("AutoPacific Codex authorization", () => {
  it("carries only the first-party consent path across existing sign-in and MFA, then returns issuer and state", () => {
    const parsed = authorizeSchema.parse(params);
    const destination = authorizeReturn(parsed);
    expect(safeAutopacificPath(destination)).toBe(destination);
    expect(autopacificMfaDestination(autopacificMfaPath(destination))).toBe(destination);
    const target = callback(parsed, { code: opaqueToken() });
    expect(target.origin + target.pathname).toBe(params.redirect_uri);
    expect(target.searchParams.get("iss")).toBe(ISSUER);
    expect(target.searchParams.get("state")).toBe(params.state);
    expect(target.searchParams.has("access_token")).toBe(false);
  });
  it("rejects unregistered clients, external redirects, alternate redirect encodings, unsupported resources and scopes", () => {
    for (const redirect_uri of ["https://other.example/callback", "http://127.1:8080/callback", "http://127.0.0.1:8080/../callback",
      "http://127.0.0.1:8080/callback?return=/", "http://127.0.0.1:80/callback", "http://localhost:99999/callback"]) {
      expect(authorizeSchema.safeParse({ ...params, redirect_uri }).success).toBe(false);
    }
    for (const extra of [{ client_id: "https://other.example/client.json" }, { resource: "https://other.example/mcp" },
      { code_challenge_method: "plain" }, { scope: SCOPE + " crm.admin" }, { state: "" }]) {
      expect(authorizeSchema.safeParse({ ...params, ...extra }).success).toBe(false);
    }
    expect(() => parameters(new URLSearchParams("state=a&state=b"))).toThrow();
  });
  it("requires a verifier for code exchange and refuses client credentials or another resource", () => {
    const exchange = { grant_type: "authorization_code", client_id: CODEX_CLIENT, code: opaqueToken(),
      redirect_uri: params.redirect_uri, code_verifier: verifier, resource: RESOURCE };
    expect(exchangeSchema.safeParse(exchange).success).toBe(true);
    expect(exchangeSchema.safeParse({ ...exchange, code_verifier: "short" }).success).toBe(false);
    expect(exchangeSchema.safeParse({ ...exchange, resource: "https://other.example" }).success).toBe(false);
    expect(exchangeSchema.safeParse({ ...exchange, client_secret: "not-supported" }).success).toBe(false);
    expect(exchangeSchema.safeParse({ grant_type: "client_credentials", client_id: CODEX_CLIENT }).success).toBe(false);
  });
  it("rejects bodies beyond the limit even without a Content-Length header", async () => {
    const request = new Request("https://example.com", { method: "POST", body: "x".repeat(401) });
    await expect(readBody(request, 400)).rejects.toThrow("Invalid request size");
  });
});
