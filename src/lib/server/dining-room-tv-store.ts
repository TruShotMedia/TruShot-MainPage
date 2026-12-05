import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { TRUSHOT_WORKSPACE_ID } from "@/lib/config";
import { getAdminContext } from "@/lib/data/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { TV_DEFAULTS, TV_PATH, type TvPhoto, type TvPreferences, type TvSlide } from "@/lib/dining-room-tv";
import { TV_SESSION_COOKIE, validTvSession } from "./dining-room-tv-auth";

export const TV_SETTINGS = "website_dining_tv_settings";
export const TV_PHOTOS = "website_dining_tv_photos";
export const TV_BUCKET = "dining-room-tv-photos";
export const TV_PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow, noarchive" };
type SettingsRow = { enabled: boolean; password_hash: string | null; session_key: string; slides: TvSlide[]; slide_seconds: number; show_titles: boolean; include_outlook: boolean };

export function tvService() {
  const service = createServiceClient();
  if (!service) throw new Error("Dining Room TV storage is not configured.");
  return service;
}
export type TvService = ReturnType<typeof tvService>;

export async function tvOwner() {
  const context = await getAdminContext();
  return Boolean(context?.membership.role === "owner" && context.membership.workspace_id === TRUSHOT_WORKSPACE_ID);
}

export async function readTvSettings(service: TvService) {
  const result = await service.from(TV_SETTINGS).select("enabled,password_hash,session_key,slides,slide_seconds,show_titles,include_outlook")
    .eq("workspace_id", TRUSHOT_WORKSPACE_ID).maybeSingle<SettingsRow>();
  if (result.error) throw result.error;
  return result.data;
}

export function tvPreferences(row: SettingsRow | null): TvPreferences {
  return row ? { enabled: row.enabled, slides: row.slides, seconds: row.slide_seconds, showTitles: row.show_titles, includeOutlook: row.include_outlook } : TV_DEFAULTS;
}

type TvSettingsUpdate = Partial<SettingsRow & { attempts: number }>;

async function updateTvColumns(service: TvService, changes: TvSettingsUpdate) {
  const { data, error } = await service.from(TV_SETTINGS).update(changes)
    .eq("workspace_id", TRUSHOT_WORKSPACE_ID).select("password_hash").maybeSingle<Pick<SettingsRow, "password_hash">>();
  if (error) throw error;
  return data;
}

async function saveTvColumns(service: TvService, changes: TvSettingsUpdate) {
  const existing = await updateTvColumns(service, changes);
  if (existing) return Boolean(existing.password_hash);

  const created = await service.from(TV_SETTINGS).insert({ workspace_id: TRUSHOT_WORKSPACE_ID, ...changes })
    .select("password_hash").single<Pick<SettingsRow, "password_hash">>();
  if (!created.error) return Boolean(created.data?.password_hash);
  if (created.error.code !== "23505") throw created.error;

  // A simultaneous first save can create the row. Update only this operation's
  // columns so a concurrently saved password or preference is never replaced.
  const retry = await updateTvColumns(service, changes);
  if (!retry) throw created.error;
  return Boolean(retry.password_hash);
}

export function writeTvSettings(service: TvService, prefs: TvPreferences) {
  return saveTvColumns(service, {
    enabled: prefs.enabled, slides: prefs.slides, slide_seconds: prefs.seconds,
    show_titles: prefs.showTitles, include_outlook: prefs.includeOutlook,
    ...(!prefs.enabled ? { session_key: randomUUID() } : {}),
  });
}

export function writeTvPassword(service: TvService, hash: string) {
  return saveTvColumns(service, { password_hash: hash, attempts: 0, session_key: randomUUID() });
}

export async function listTvPhotos(service: TvService, showHidden = false) {
  const query = service.from(TV_PHOTOS).select("id,label,enabled,width,height").eq("workspace_id", TRUSHOT_WORKSPACE_ID)
    .order("created_at").order("id");
  const { data, error } = await (showHidden ? query : query.eq("enabled", true)).returns<TvPhoto[]>();
  if (error) throw error;
  return data ?? [];
}

export const tvStoragePath = (id: string) => `${TRUSHOT_WORKSPACE_ID}/${id}.jpg`;

export async function tvSession(settings: SettingsRow | null) {
  const jar = await cookies();
  return Boolean(settings?.enabled && settings.password_hash && validTvSession(jar.get(TV_SESSION_COOKIE)?.value, settings.session_key));
}

export const tvCookieOptions = { httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", path: TV_PATH };

export function tvJson(body: unknown, status = 200, extra?: Record<string, string>) {
  return Response.json(body, { status, headers: { ...TV_PRIVATE_HEADERS, ...extra } });
}

export function tvSameOrigin(request: Request) {
  if (request.headers.has("sec-fetch-site")) return request.headers.get("sec-fetch-site") === "same-origin";
  return request.headers.get("origin") === new URL(request.url).origin;
}

export async function tvReadBody(request: Request, limit = 4096) {
  if (Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (part.value.length > limit - size) { await reader.cancel(); return null; }
      bytes.set(part.value, size);
      size += part.value.length;
    }
    return new Response(bytes.subarray(0, size), { headers: { "Content-Type": request.headers.get("content-type") ?? "application/octet-stream" } });
  } catch { return null; }
}
