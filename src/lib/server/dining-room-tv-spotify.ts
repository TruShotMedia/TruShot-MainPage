import "server-only";
import type { TvSpotifyState, TvSpotifyTrack } from "@/lib/dining-room-tv";

function config() {
  const { TV_SPOTIFY_CLIENT_ID: id, TV_SPOTIFY_CLIENT_SECRET: secret, TV_SPOTIFY_REFRESH_TOKEN: refreshToken } = process.env;
  return id && secret && refreshToken ? { id, secret, refreshToken } : null;
}
export const tvSpotifyEnabled = () => config() !== null;

const tokenEndpoint = "https://accounts.spotify.com/api/token";
const playbackEndpoint = "https://api.spotify.com/v1/me/player";
const spotifyFetch = (endpoint: string, init: RequestInit) => fetch(endpoint, {
  ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3_500),
});
const disabled: TvSpotifyState = { track: null, pollAfterSeconds: null };
const idle: TvSpotifyState = { track: null, pollAfterSeconds: 60 };
const temporarilyUnavailable: TvSpotifyState = { track: null, pollAfterSeconds: 120 };

function object(value: unknown) {
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

export function readPlayingTrack(raw: unknown): TvSpotifyTrack | null {
  const state = object(raw);
  // A hidden/unknown private-session flag, paused playback, ads and podcasts are not shown.
  if (state?.is_playing !== true || object(state.device)?.is_private_session !== false) return null;
  const item = object(state.item);
  if (item?.type !== "track" || item.is_local === true || typeof item.name !== "string" || !item.name.trim()) return null;
  const url = object(item.external_urls)?.spotify;
  if (typeof url !== "string" || !/^https:\/\/open\.spotify\.com\/track\/[a-z0-9]+$/i.test(url)) return null;
  const artists = Array.isArray(item.artists) ? item.artists.flatMap(artist => {
    const name = object(artist)?.name;
    return typeof name === "string" && name.trim() ? [name] : [];
  }) : [];
  if (!artists.length) return null;
  const images = object(item.album)?.images;
  const cover = Array.isArray(images) ? images.map(image => object(image)?.url)
    .find((url): url is string => typeof url === "string" && /^https:\/\/i\.scdn\.co\/image\/[a-z0-9]+$/i.test(url)) : undefined;
  return { title: item.name, artist: artists.join(", "), url, cover: cover ?? null };
}

// Only a short-lived, single-account cache. Auth is checked on every route hit,
// before anything here is read. Cold starts can always rehydrate from server env.
let access: { token: string; expires: number } | undefined;
let rotatedRefreshToken: string | undefined;
let last: { state: TvSpotifyState; expires: number } | undefined;
let inFlight: Promise<TvSpotifyState> | undefined;

async function afterThrottle(response: Response): Promise<TvSpotifyState> {
  const raw = object(await response.json().catch(() => null));
  const quotaExceeded = object(raw?.error)?.reason === "QUOTA_EXCEEDED";
  const retryAfter = Number(response.headers.get("Retry-After")) || 0;
  return { track: null, pollAfterSeconds: Math.max(quotaExceeded ? 3600 : 60, retryAfter) };
}

async function query(credentials: NonNullable<ReturnType<typeof config>>): Promise<TvSpotifyState> {
  if (!access || access.expires <= Date.now()) {
    const response = await spotifyFetch(tokenEndpoint, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${credentials.id}:${credentials.secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: rotatedRefreshToken ?? credentials.refreshToken }),
    });
    if (response.status === 429) return afterThrottle(response);
    const token = object(await response.json().catch(() => null));
    if (response.status === 401 || token?.error === "invalid_grant") return disabled;
    if (!response.ok || typeof token?.access_token !== "string" || typeof token.expires_in !== "number" || token.expires_in <= 0) return temporarilyUnavailable;
    if (typeof token.refresh_token === "string" && token.refresh_token) rotatedRefreshToken = token.refresh_token;
    access = { token: token.access_token, expires: Date.now() + Math.max(0, token.expires_in - 30) * 1000 };
  }
  const response = await spotifyFetch(playbackEndpoint, { headers: { Authorization: `Bearer ${access.token}` } });
  if (response.status === 204) return idle;
  if (response.status === 429) return afterThrottle(response);
  if (response.status === 403) return { track: null, pollAfterSeconds: 600 };
  if (!response.ok) {
    if (response.status === 401) access = undefined;
    return temporarilyUnavailable;
  }
  const track = readPlayingTrack(await response.json());
  return track ? { track, pollAfterSeconds: 15 } : idle;
}

export function readTvSpotify(): TvSpotifyState | Promise<TvSpotifyState> {
  const credentials = config();
  if (!credentials) return disabled;
  if (last && last.expires > Date.now()) return last.state;
  if (inFlight) return inFlight;
  inFlight = query(credentials).catch(() => {
    console.warn("Dining Room TV: Spotify playback lookup failed.");
    return temporarilyUnavailable;
  }).then(state => {
    const seconds = state.pollAfterSeconds;
    const cacheSeconds = seconds === null ? 600 : state.track ? 8 : state === idle ? 20 : seconds;
    last = { state, expires: Date.now() + cacheSeconds * 1000 };
    return state;
  }).finally(() => { inFlight = undefined; });
  return inFlight;
}
