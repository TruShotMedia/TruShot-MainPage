"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { TvSnapshot } from "@/lib/dining-room-tv";
import { DiningRoomTvPhotoCache } from "@/lib/dining-room-tv-photo-cache";

const serverSnapshot = () => undefined;

export function useTvPhoto(photos: TvSnapshot["photos"] | undefined, index: number, upcomingIndex?: number) {
  const [cache] = useState(() => new DiningRoomTvPhotoCache());
  const clear = useCallback(() => cache.clear(), [cache]);
  const length = photos?.length ?? 0;
  const current = photos?.[index]?.id;
  const next = length > 1 ? photos?.[(index + 1) % length]?.id : undefined;
  const previous = length > 2 ? photos?.[(index + length - 1) % length]?.id : undefined;
  const upcoming = upcomingIndex === undefined ? undefined : photos?.[upcomingIndex]?.id;
  const read = useCallback(() => cache.read(current), [cache, current]);
  const readUpcoming = useCallback(() => cache.read(upcoming), [cache, upcoming]);
  const src = useSyncExternalStore(cache.subscribe, read, serverSnapshot);
  const upcomingSrc = useSyncExternalStore(cache.subscribe, readUpcoming, serverSnapshot);

  useEffect(() => clear, [clear]);
  useEffect(() => {
    cache.keep([current, next, previous]);
    let active = true;
    // Download the visible photo first. Only then warm the next photo; keep
    // the previous one if it was already loaded so back navigation is quick.
    void cache.load(current).then(() => active ? cache.load(next) : undefined);
    return () => { active = false; };
  }, [cache, current, next, previous, photos]);
  return { src, upcomingSrc, clear };
}
