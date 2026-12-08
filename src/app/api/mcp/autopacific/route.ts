import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { database, eligibleAccount, findGrant } from "@/lib/autopacific-mcp/grants";
import { challengeHeader, opaqueSchema, privateHeaders, tokenHash } from "@/lib/autopacific-mcp/protocol";
import { calendarServer } from "@/lib/autopacific-mcp/tools";
import { SITE_URL } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const unauthorized = () => new Response(null, { status: 401, headers: { ...privateHeaders, "WWW-Authenticate": challengeHeader } });
const notAllowed = () => new Response(null, { status: 405, headers: { ...privateHeaders, Allow: "POST" } });

async function authenticate(request: Request) {
  const header = request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]+)$/i);
  const token = opaqueSchema.safeParse(header?.[1]);
  if (!token.success) return null;
  const db = database(), hash = tokenHash(token.data);
  const owner = await findGrant(db, hash);
  return owner && await eligibleAccount(db, owner) ? { db, hash } : null;
}

export async function POST(request: Request) {
  if (request.headers.has("origin") && request.headers.get("origin") !== SITE_URL)
    return new Response(null, { status: 403, headers: privateHeaders });
  try {
    const access = await authenticate(request);
    if (!access) return unauthorized();
    const server = calendarServer(access.db, access.hash);
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, maxRequestBodySize: 16_384 });
    try {
      await server.connect(transport);
      const response = await transport.handleRequest(request);
      const headers = new Headers(response.headers);
      for (const [key, value] of Object.entries(privateHeaders)) headers.set(key, value);
      return new Response(response.body, { status: response.status, headers });
    } finally { await server.close(); }
  } catch { return new Response(null, { status: 503, headers: privateHeaders }); }
}

export async function GET(request: Request) {
  // No server-side event stream or MCP session is needed for normal lookups.
  try { return await authenticate(request) ? notAllowed() : unauthorized(); }
  catch { return new Response(null, { status: 503, headers: privateHeaders }); }
}
export async function DELETE() { return notAllowed(); }
