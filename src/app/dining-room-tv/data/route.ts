import { cookies } from "next/headers";
import { TRUSHOT_WORKSPACE_ID } from "@/lib/config";
import { formatBrisbaneDate } from "@/lib/calendar-reminder-logic";
import { validTvPassword, type TvSnapshot } from "@/lib/dining-room-tv";
import { issueTvSession, TV_SESSION_COOKIE, TV_SESSION_SECONDS, verifyTvPassword } from "@/lib/server/dining-room-tv-auth";
import { readTvCalendar } from "@/lib/server/dining-room-tv-calendar";
import { tvSpotifyEnabled } from "@/lib/server/dining-room-tv-spotify";
import { listTvPhotos, readTvSettings, tvCookieOptions, tvJson, tvPreferences, tvReadBody, tvSameOrigin, tvService, tvSession } from "@/lib/server/dining-room-tv-store";

export async function POST(request: Request) {
  if (!tvSameOrigin(request)) return tvJson({ error: "Request not permitted." }, 403);
  const body = await (await tvReadBody(request))?.json().catch(() => null);
  if (!validTvPassword(body?.password)) return tvJson({ error: "Check your TV password and try again." }, 401);
  try {
    const service = tvService();
    const settings = await readTvSettings(service);
    if (!settings?.enabled || !settings.password_hash) return tvJson({ error: "Enable the display in CRM settings first." }, 403);
    const { data: allowed, error } = await service.rpc("consume_dining_tv_attempt", { p_workspace_id: TRUSHOT_WORKSPACE_ID });
    if (error) throw error;
    if (!allowed) return tvJson({ error: "Too many attempts. Wait a few minutes and try again." }, 429, { "Retry-After": "300" });
    if (!await verifyTvPassword(body.password, settings.password_hash)) return tvJson({ error: "Check your TV password and try again." }, 401);
    (await cookies()).set(TV_SESSION_COOKIE, issueTvSession(settings.session_key), { ...tvCookieOptions, maxAge: TV_SESSION_SECONDS });
    return tvJson({ ok: true });
  } catch { return tvJson({ error: "The display couldn’t be unlocked. Try again shortly." }, 503); }
}

export async function GET() {
  try {
    // No calendar or photo query takes place until the kiosk cookie is validated.
    const jar = await cookies();
    if (!jar.has(TV_SESSION_COOKIE)) return tvJson({ error: "Unlock the display to continue." }, 401);
    const service = tvService();
    const settings = await readTvSettings(service);
    if (!settings || !await tvSession(settings)) return tvJson({ error: "Unlock the display to continue." }, 401);
    const prefs = tvPreferences(settings);
    const [photos, calendar] = await Promise.all([
      prefs.slides.some(slide => slide === "dashboard" || slide === "photos") ? listTvPhotos(service) : [],
      prefs.slides.some(slide => slide === "agenda" || slide === "dashboard") ? readTvCalendar(service, prefs).catch(() => null) : null,
    ]);
    const token = jar.get(TV_SESSION_COOKIE)?.value;
    // Keep an active TV signed in; a dormant device still expires after 30 days.
    if (Number(token?.split(".")[0]) - Math.floor(Date.now() / 1000) < 7 * 86_400) {
      jar.set(TV_SESSION_COOKIE, issueTvSession(settings.session_key), { ...tvCookieOptions, maxAge: TV_SESSION_SECONDS });
    }
    const snapshot: TvSnapshot = { slides: prefs.slides, seconds: prefs.seconds, photos: photos.map(({ id, width, height }) => ({ id, width, height })),
      bookings: calendar?.bookings ?? [], today: calendar?.today ?? formatBrisbaneDate(new Date()), calendarUnavailable: !calendar && prefs.slides.some(slide => slide === "agenda" || slide === "dashboard"),
      ...(tvSpotifyEnabled() ? { spotifyEnabled: true } : {}) };
    return tvJson(snapshot);
  } catch { return tvJson({ error: "The display couldn’t refresh. It will retry automatically." }, 503); }
}

export async function DELETE(request: Request) {
  if (!tvSameOrigin(request)) return tvJson({ error: "Request not permitted." }, 403);
  (await cookies()).set(TV_SESSION_COOKIE, "", { ...tvCookieOptions, maxAge: 0 });
  return tvJson({ ok: true });
}
