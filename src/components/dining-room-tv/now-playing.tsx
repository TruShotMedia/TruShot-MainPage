"use client";

import { useEffect, useState } from "react";
import { Music2 } from "lucide-react";
import { TV_SPOTIFY_PATH, type TvSpotifyState, type TvSpotifyTrack } from "@/lib/dining-room-tv";
import styles from "./display.module.css";

function Artwork({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    // eslint-disable-next-line @next/next/no-img-element -- Use Spotify's original artwork without cropping or optimisation.
    ? <img className={styles.nowPlayingCover} src={src} width={56} height={56} alt="" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : <span className={styles.nowPlayingCover} aria-hidden="true"><Music2 size={22} /></span>;
}

export function NowPlaying() {
  const [track, setTrack] = useState<TvSpotifyTrack | null>(null);

  useEffect(() => {
    let active: AbortController | null = null;
    let timer: number | undefined;
    let nextCheck = 0;
    let stopped = false;

    async function poll() {
      const controller = new AbortController();
      active = controller;
      const timeout = window.setTimeout(() => controller.abort(), 10_000);
      let wait: number | null = 120;
      try {
        const response = await fetch(TV_SPOTIFY_PATH, { signal: controller.signal, cache: "no-store" });
        if (active !== controller) return;
        if (response.status === 401 || response.status === 403) {
          wait = null;
          setTrack(null);
        } else if (response.ok) {
          const info: TvSpotifyState = await response.json();
          if (active !== controller) return;
          setTrack(info.track ?? null);
          wait = info.pollAfterSeconds;
        } else setTrack(null);
      } catch { if (active === controller) setTrack(null); }
      finally {
        window.clearTimeout(timeout);
        if (active === controller) {
          active = null;
          if (wait === null) stopped = true;
          else nextCheck = Date.now() + Math.min(2_147_483, Math.max(15, wait || 120)) * 1000;
          schedule();
        }
      }
    }

    function suspend() {
      window.clearTimeout(timer);
      const controller = active;
      active = null;
      controller?.abort();
    }

    function schedule() {
      window.clearTimeout(timer);
      if (document.hidden || !navigator.onLine) {
        suspend();
        setTrack(null);
      } else if (!stopped && !active) {
        const delay = nextCheck - Date.now();
        if (delay > 0) timer = window.setTimeout(schedule, delay);
        else void poll();
      }
    }

    schedule();
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("online", schedule);
    window.addEventListener("offline", schedule);
    return () => {
      stopped = true;
      suspend();
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("online", schedule);
      window.removeEventListener("offline", schedule);
    };
  }, []);

  if (!track) return null;
  return <a className={styles.nowPlaying} href={track.url} target="_blank" rel="noreferrer"
    aria-label={`Now playing: ${track.title} by ${track.artist}. Open in Spotify`}
    title={`${track.title} — ${track.artist}`}>
    <Artwork key={track.cover} src={track.cover} />
    <span className={styles.nowPlayingText}>
      <span className={styles.nowPlayingLabel}>Now playing</span>
      <strong>{track.title}</strong>
      <span>{track.artist}</span>
    </span>
    <span className={styles.nowPlayingBrand}>
      <span className={styles.nowPlayingBars} key={track.url} aria-hidden="true"><i /><i /><i /></span>
      {/* eslint-disable-next-line @next/next/no-img-element -- The official logo is already an SVG. */}
      <img src="/brand/spotify-full-white.svg" width={76} height={21} alt="Spotify" />
    </span>
  </a>;
}
