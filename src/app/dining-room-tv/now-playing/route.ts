import { cookies } from "next/headers";
import { TV_SESSION_COOKIE } from "@/lib/server/dining-room-tv-auth";
import { readTvSpotify, tvSpotifyEnabled } from "@/lib/server/dining-room-tv-spotify";
import { readTvSettings, tvJson, tvService, tvSession } from "@/lib/server/dining-room-tv-store";

export async function GET() {
  try {
    if (!(await cookies()).has(TV_SESSION_COOKIE)) return tvJson({ track: null }, 401);
    if (!await tvSession(await readTvSettings(tvService()))) return tvJson({ track: null }, 401);
    if (!tvSpotifyEnabled()) return tvJson({ track: null, pollAfterSeconds: null });
    return tvJson(await readTvSpotify());
  } catch {
    return tvJson({ track: null, pollAfterSeconds: 120 }, 503);
  }
}
