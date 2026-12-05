export const TV_PATH = "/dining-room-tv";
export const TV_ADMIN_PATH = "/admin/dining-room-tv";
export const TV_API_PATH = "/dining-room-tv/data";
export const TV_SPOTIFY_PATH = "/dining-room-tv/now-playing";
export const TV_MAX_IMAGE_BYTES = 3_800_000;
export const TV_MAX_EDGE = 4096;
export const TV_SLIDES = [
  { id: "dashboard", name: "Photo + agenda", summary: "A featured photo, today's date, and the next few bookings." },
  { id: "agenda", name: "Week ahead", summary: "A seven-day calendar of bookings, deadlines and travel." },
  { id: "photos", name: "Photo gallery", summary: "An edge-to-edge slideshow of the photos you choose." },
  { id: "clock", name: "Clock", summary: "A large, quiet Brisbane clock with the date." },
] as const;
export type TvSlide = typeof TV_SLIDES[number]["id"];
export type TvPreferences = { enabled: boolean; slides: TvSlide[]; seconds: number; showTitles: boolean; includeOutlook: boolean };
export const TV_DEFAULTS: TvPreferences = { enabled: false, slides: ["dashboard", "agenda", "photos", "clock"], seconds: 25, showTitles: true, includeOutlook: false };
export type TvPhoto = { id: string; label: string; enabled: boolean; width: number; height: number };
export type TvBooking = { id: string; day: string; time: string | null; title: string; kind: string; client?: string };
export type TvSnapshot = { slides: TvSlide[]; seconds: number; photos: { id: string; width: number; height: number }[]; bookings: TvBooking[]; today: string; calendarUnavailable: boolean; spotifyEnabled?: boolean };
export type TvSpotifyTrack = { title: string; artist: string; url: string; cover: string | null };
export type TvSpotifyState = { track: TvSpotifyTrack | null; pollAfterSeconds: number | null };

export function readTvPreferences(raw: unknown): TvPreferences | null {
  if (!raw || typeof raw !== "object") return null;
  const { enabled, slides, seconds, showTitles, includeOutlook } = raw as Partial<TvPreferences>;
  if (typeof enabled !== "boolean" || typeof showTitles !== "boolean" || typeof includeOutlook !== "boolean"
    || typeof seconds !== "number" || !Number.isInteger(seconds) || seconds < 10 || seconds > 120
    || !Array.isArray(slides) || !slides.length || slides.length > TV_SLIDES.length
    || new Set(slides).size !== slides.length || !slides.every(id => TV_SLIDES.some(slide => slide.id === id))) return null;
  return { enabled, slides, seconds, showTitles, includeOutlook };
}

export function validTvPassword(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 12 && value.length <= 128;
}

export const tvIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const tvPhotoUrl = (id: string) => `${TV_PATH}/photo/${id}`;
