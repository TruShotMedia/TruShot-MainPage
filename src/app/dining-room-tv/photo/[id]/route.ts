import { TRUSHOT_WORKSPACE_ID } from "@/lib/config";
import { tvIdPattern } from "@/lib/dining-room-tv";
import { readTvSettings, TV_BUCKET, TV_PHOTOS, TV_PRIVATE_HEADERS, tvJson, tvOwner, tvService, tvSession, tvStoragePath } from "@/lib/server/dining-room-tv-store";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!tvIdPattern.test(id)) return tvJson({ error: "Photo not found." }, 404);
  try {
    const service = tvService();
    const preview = new URL(request.url).searchParams.has("preview");
    if (preview ? !await tvOwner() : !await tvSession(await readTvSettings(service))) return tvJson({ error: "Photo not found." }, 404);
    const query = service.from(TV_PHOTOS).select("id").eq("workspace_id", TRUSHOT_WORKSPACE_ID).eq("id", id);
    const { data } = await (preview ? query : query.eq("enabled", true)).maybeSingle();
    if (!data) return tvJson({ error: "Photo not found." }, 404);
    const image = await service.storage.from(TV_BUCKET).download(tvStoragePath(id));
    if (!image.data || image.error) return tvJson({ error: "Photo not found." }, 404);
    return new Response(image.data, { headers: { ...TV_PRIVATE_HEADERS, "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff" } });
  } catch { return tvJson({ error: "Photo not found." }, 404); }
}
