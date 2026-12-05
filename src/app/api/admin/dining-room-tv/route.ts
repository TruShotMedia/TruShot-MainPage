import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { TRUSHOT_WORKSPACE_ID } from "@/lib/config";
import { readTvPreferences, TV_MAX_EDGE, TV_MAX_IMAGE_BYTES, tvIdPattern, validTvPassword } from "@/lib/dining-room-tv";
import { hashTvPassword } from "@/lib/server/dining-room-tv-auth";
import { listTvPhotos, readTvSettings, TV_BUCKET, TV_PHOTOS, tvJson, tvOwner, tvPreferences, tvReadBody, tvSameOrigin, tvService, tvStoragePath, writeTvPassword, writeTvSettings } from "@/lib/server/dining-room-tv-store";

const workspace = TRUSHOT_WORKSPACE_ID;
const tvPhotoLimit = 60;
export async function GET() {
  try {
    if (!await tvOwner()) return tvJson({ error: "Only the CRM owner can manage this display." }, 403);
    const service = tvService();
    const [settings, photos] = await Promise.all([readTvSettings(service), listTvPhotos(service, true)]);
    return tvJson({ preferences: tvPreferences(settings), configured: settings !== null, hasPassword: Boolean(settings?.password_hash), photos });
  } catch { return tvJson({ error: "Display settings aren’t available right now." }, 503); }
}

export async function POST(request: Request) {
  if (!tvSameOrigin(request)) return tvJson({ error: "Request not permitted." }, 403);
  try {
    if (!await tvOwner()) return tvJson({ error: "Only the CRM owner can manage this display." }, 403);
    const service = tvService();
    if (request.headers.get("content-type")?.startsWith("multipart/form-data;")) {
      const existing = await readTvSettings(service);
      if (!existing) return tvJson({ error: "Save the TV settings before uploading photos." }, 409);
      const count = await service.from(TV_PHOTOS).select("id", { count: "exact", head: true }).eq("workspace_id", workspace);
      if (count.error) throw count.error;
      if ((count.count ?? 0) >= tvPhotoLimit) return tvJson({ error: "Remove a photo before adding another. The gallery holds up to 60 photos." }, 409);
      const body = await (await tvReadBody(request, TV_MAX_IMAGE_BYTES + 16_384))?.formData().catch(() => null);
      const image = body?.get("photo");
      if (!(image instanceof File) || image.size === 0 || image.size > TV_MAX_IMAGE_BYTES || image.type !== "image/jpeg") return tvJson({ error: "Choose a supported photo and try again." }, 400);
      const filename = body?.get("label");
      const label = typeof filename === "string" ? filename.trim().slice(0, 120) || "Photo" : "Photo";
      const source = Buffer.from(await image.arrayBuffer());
      let normalized;
      try {
        const processor = sharp(source, { limitInputPixels: TV_MAX_EDGE ** 2, failOn: "warning" });
        if ((await processor.metadata()).format !== "jpeg") return tvJson({ error: "The prepared photo wasn’t a valid JPEG." }, 400);
        normalized = await processor.autoOrient().resize(TV_MAX_EDGE, TV_MAX_EDGE, { fit: "inside", withoutEnlargement: true })
          .toColourspace("srgb").jpeg({ quality: 88, mozjpeg: true }).toBuffer({ resolveWithObject: true });
      } catch { return tvJson({ error: "This photo couldn’t be read. Try another image." }, 400); }
      if (normalized.info.size > TV_MAX_IMAGE_BYTES) return tvJson({ error: "This photo is still too large. Try a JPG copy." }, 400);
      const id = randomUUID(), storage = service.storage.from(TV_BUCKET), path = tvStoragePath(id);
      const upload = await storage.upload(path, normalized.data, { contentType: "image/jpeg", upsert: false });
      if (upload.error) throw upload.error;
      const saved = await service.from(TV_PHOTOS).insert({ id, workspace_id: workspace, label, width: normalized.info.width, height: normalized.info.height });
      if (saved.error) { await storage.remove([path]); throw saved.error; }
      return tvJson({ photo: { id, label, width: normalized.info.width, height: normalized.info.height, enabled: true } }, 201);
    }

    const payload = await (await tvReadBody(request))?.json().catch(() => null);
    if (payload?.action === "set-password") {
      if (!validTvPassword(payload.password)) return tvJson({ error: "Choose a password with 12–128 characters." }, 400);
      const hash = await hashTvPassword(payload.password);
      await writeTvPassword(service, hash);
      return tvJson({ ok: true, hasPassword: true });
    }
    if (payload?.action === "toggle-photo" || payload?.action === "remove-photo") {
      if (typeof payload.id !== "string" || !tvIdPattern.test(payload.id)) return tvJson({ error: "Photo not found." }, 404);
      const where = service.from(TV_PHOTOS);
      if (payload.action === "toggle-photo" && typeof payload.enabled === "boolean") {
        const { error } = await where.update({ enabled: payload.enabled }).eq("workspace_id", workspace).eq("id", payload.id);
        if (error) throw error;
        return tvJson({ ok: true });
      }
      if (payload.action === "remove-photo") {
        const removed = await service.storage.from(TV_BUCKET).remove([tvStoragePath(payload.id)]);
        if (removed.error) throw removed.error;
        const { error } = await where.delete().eq("workspace_id", workspace).eq("id", payload.id);
        if (error) throw error;
        return tvJson({ ok: true });
      }
    }
    const prefs = readTvPreferences(payload?.preferences);
    if (!prefs) return tvJson({ error: "Pick at least one slide and a duration between 10 and 120 seconds." }, 400);
    if (prefs.enabled && !(await readTvSettings(service))?.password_hash) return tvJson({ error: "Set a password before turning the display on." }, 400);
    const hasPassword = await writeTvSettings(service, prefs);
    return tvJson({ ok: true, hasPassword });
  } catch { return tvJson({ error: "Your changes couldn’t be saved. Try again shortly." }, 503); }
}
