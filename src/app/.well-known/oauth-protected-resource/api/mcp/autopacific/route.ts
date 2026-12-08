import { privateHeaders, resourceMetadata } from "@/lib/autopacific-mcp/protocol";

export const runtime = "nodejs";
export function GET() { return Response.json(resourceMetadata, { headers: privateHeaders }); }
