import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { AUTOPACIFIC_CODEX_PATH } from "@/lib/autopacific-access";
import { SITE_URL } from "@/lib/config";

export const PATH = "/api/mcp/autopacific";
export const RESOURCE = SITE_URL + PATH;
export const ISSUER_PATH = "/api/mcp/autopacific-oauth";
export const ISSUER = SITE_URL + ISSUER_PATH;
export const RESOURCE_METADATA = SITE_URL + "/.well-known/oauth-protected-resource" + PATH;
export const CODEX_CLIENT = "https://chatgpt.com/oauth/codex/client.json";
export const SCOPE = "autopacific.calendar";
export const CODE_SECONDS = 120;
export const ACCESS_SECONDS = 60 * 60;
export const GRANT_SECONDS = 30 * 24 * 60 * 60;

export const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive", "X-Content-Type-Options": "nosniff" };

export const opaqueToken = () => randomBytes(32).toString("base64url");
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const pkceHash = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");
export const opaqueSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const verifierSchema = z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/);
const redirectSchema = z.string().max(140).refine((value) => {
  // Pin the known Codex client metadata and loopback path. Never fetch a caller-supplied URL.
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost):[1-9][0-9]{0,4}\/callback$/.test(value)) return false;
  try { const url = new URL(value); return url.href === value && Number(url.port) >= 1024; }
  catch { return false; }
});
const requestedScope = z.string().max(120).refine((value) => {
  const scopes = value.split(" ").filter(Boolean);
  return scopes.includes(SCOPE) && scopes.every(scope => scope === SCOPE || scope === "offline_access");
}).optional();

export const authorizeSchema = z.strictObject({
  client_id: z.literal(CODEX_CLIENT),
  response_type: z.literal("code"),
  redirect_uri: redirectSchema,
  code_challenge: opaqueSchema,
  code_challenge_method: z.literal("S256"),
  state: z.string().regex(/^[\x21-\x7e]{1,512}$/),
  resource: z.literal(RESOURCE).optional(),
  scope: requestedScope,
});
export const exchangeSchema = z.discriminatedUnion("grant_type", [
  z.strictObject({
    grant_type: z.literal("authorization_code"), client_id: z.literal(CODEX_CLIENT), resource: z.literal(RESOURCE).optional(),
    code: opaqueSchema, redirect_uri: redirectSchema, code_verifier: verifierSchema,
  }),
  z.strictObject({
    grant_type: z.literal("refresh_token"), client_id: z.literal(CODEX_CLIENT), resource: z.literal(RESOURCE).optional(),
    refresh_token: opaqueSchema, scope: requestedScope,
  }),
]);
export type Authorization = z.infer<typeof authorizeSchema>;
export type Exchange = z.infer<typeof exchangeSchema>;
export function parameters(input: URLSearchParams) {
  const values: Record<string, string> = Object.create(null);
  for (const [key, value] of input) {
    if (Object.hasOwn(values, key)) throw new Error("Duplicate OAuth field");
    values[key] = value;
  }
  return values;
}

export async function readBody(request: Request, limit: number) {
  if (!request.body || Number(request.headers.get("content-length")) > limit) throw new Error("Invalid request size");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, body = "";
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.byteLength;
      if (size > limit) throw new Error("Invalid request size");
      body += decoder.decode(item.value, { stream: true });
    }
    return body + decoder.decode();
  } finally {
    // Release rather than await cancel on the request body; the host owns it.
    reader.releaseLock();
  }
}

export function authorizeReturn(params: Authorization) {
  return AUTOPACIFIC_CODEX_PATH + "?" + new URLSearchParams(Object.entries(params));
}
export function callback(params: Authorization, result: { code: string } | { error: "access_denied" }) {
  const url = new URL(params.redirect_uri);
  url.search = new URLSearchParams({ ...result, state: params.state, iss: ISSUER }).toString();
  return url;
}

export const issuerMetadata = {
  issuer: ISSUER,
  authorization_endpoint: SITE_URL + AUTOPACIFIC_CODEX_PATH,
  token_endpoint: ISSUER + "/token",
  code_challenge_methods_supported: ["S256"],
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: [SCOPE, "offline_access"],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
};

export const resourceMetadata = {
  resource: RESOURCE, authorization_servers: [ISSUER], scopes_supported: [SCOPE],
  bearer_methods_supported: ["header"], resource_name: "AutoPacific Videographer Calendar",
};

export const challengeHeader = 'Bearer resource_metadata="' + RESOURCE_METADATA + '", scope="' + SCOPE + '"';
