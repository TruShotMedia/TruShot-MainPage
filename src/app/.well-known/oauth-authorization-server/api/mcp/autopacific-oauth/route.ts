import { issuerMetadata, privateHeaders } from "@/lib/autopacific-mcp/protocol";

export const runtime = "nodejs";
export function GET() { return Response.json(issuerMetadata, { headers: privateHeaders }); }
