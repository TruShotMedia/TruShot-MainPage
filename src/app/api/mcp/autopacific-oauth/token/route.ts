import { database, exchangeToken } from "@/lib/autopacific-mcp/grants";
import { exchangeSchema, parameters, privateHeaders, readBody } from "@/lib/autopacific-mcp/protocol";
import { SITE_URL } from "@/lib/config";

export const runtime = "nodejs";
const failure = (error: string, status = 400) => Response.json({ error }, { status, headers: privateHeaders });

export async function POST(request: Request) {
  if (request.headers.has("authorization") || (request.headers.has("origin") && request.headers.get("origin") !== SITE_URL))
    return failure("invalid_client", 403);
  if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get("content-type") ?? ""))
    return failure("invalid_request");
  let input;
  try { input = exchangeSchema.safeParse(parameters(new URLSearchParams(await readBody(request, 4096)))); }
  catch { return failure("invalid_request"); }
  if (!input.success) return failure("invalid_request");
  try {
    const result = await exchangeToken(database(), input.data);
    return result ? Response.json(result, { headers: privateHeaders }) : failure("invalid_grant");
  } catch { return failure("temporarily_unavailable", 503); }
}
