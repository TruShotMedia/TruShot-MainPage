"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, ImageIcon, LockKeyhole, Maximize, Monitor, Pause, Play } from "lucide-react";
import { TV_API_PATH, TV_SLIDES, type TvBooking, type TvSlide, type TvSnapshot } from "@/lib/dining-room-tv";
import { TV_REQUEST_TIMEOUT_MS } from "@/lib/dining-room-tv-photo-cache";
import { getTvLighting } from "./lighting";
import { NowPlaying } from "./now-playing";
import { getOvernightWindow, TV_TIME_ZONE } from "./overnight";
import { useTvPhoto } from "./use-tv-photo";
import { VigilScreen } from "./vigil";
import styles from "./display.module.css";
import vigilStyles from "./vigil.module.css";

const zone = TV_TIME_ZONE;
const time = new Intl.DateTimeFormat("en-AU", { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true });
const date = new Intl.DateTimeFormat("en-AU", { timeZone: zone, weekday: "long", day: "numeric", month: "long" });
const day = new Intl.DateTimeFormat("en-AU", { timeZone: zone, weekday: "short", day: "numeric", month: "short" });
const weekday = new Intl.DateTimeFormat("en-AU", { timeZone: zone, weekday: "short" });
const monthDay = new Intl.DateTimeFormat("en-AU", { timeZone: zone, day: "numeric" });
const dateTime = (value: string, at = "12:00") => new Date(`${value}T${at}:00+10:00`);
const timeLabel = (value: TvBooking) => value.time ? time.format(dateTime(value.day, value.time)) : "All day";
const pageSize = 6;
const refreshMs = 120_000;
const wrap = (index: number, count: number) => count ? ((index % count) + count) % count : 0;
const usesPhoto = (slide: TvSlide) => slide === "dashboard" || slide === "photos";

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
  else void document.documentElement.requestFullscreen?.().catch(() => undefined);
}

function frameAt(position: number, slides: TvSlide[], photoCount: number) {
  const cycle = slides.length ? Math.floor(position / slides.length) : 0;
  return { position, cycle, kind: slides[wrap(position, slides.length)] ?? "clock", photoIndex: wrap(cycle, photoCount) } as const;
}
type TvFrame = ReturnType<typeof frameAt>;

function Photo({ item, src }: { item: TvSnapshot["photos"][number] | undefined; src: string | null | undefined }) {
  const [failed, setFailed] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    // Browsers can defer decoding an offscreen image until paint. Decode the
    // actual mounted image so revealing the prepared frame doesn't replace it.
    void image.current?.decode?.().catch(() => undefined);
  }, [src]);
  if (!item || !src || failed) return <div className={styles.photoEmpty}><ImageIcon size={42} aria-hidden="true" />
    <span>{!item ? "Your photos will appear here" : failed || src === null ? "This photo is temporarily unavailable" : "Loading photo…"}</span>
  </div>;
  return <div className={styles.photo}>
    {/* eslint-disable-next-line @next/next/no-img-element -- The private, cookie-gated original must not use the public image optimizer. */}
    <img ref={image} src={src} width={item.width} height={item.height} alt="" decoding="async" onError={() => setFailed(true)} />
  </div>;
}

function Agenda({ bookings, empty, condensed = false }: { bookings: TvBooking[]; empty: string; condensed?: boolean }) {
  if (!bookings.length) return <div className={styles.agendaEmpty}><CalendarDays aria-hidden="true" /><p>{empty}</p></div>;
  return <ul className={styles.agenda} data-condensed={condensed || undefined}>{bookings.map(item =>
    <li key={item.id}>
      <div className={styles.when}><span>{day.format(dateTime(item.day))}</span><strong>{timeLabel(item)}</strong></div>
      <div className={styles.booking}><strong>{item.title}</strong><span>{item.kind}{item.client ? ` · ${item.client}` : ""}</span></div>
    </li>,
  )}</ul>;
}

function WeekRibbon({ snapshot }: { snapshot: TvSnapshot }) {
  const counts = new Map<string, number>();
  for (const booking of snapshot.bookings) counts.set(booking.day, (counts.get(booking.day) ?? 0) + 1);
  return <ol className={styles.weekRibbon} aria-label="Next seven days">
    {Array.from({ length: 7 }, (_, index) => {
      const instant = new Date(dateTime(snapshot.today).getTime() + index * 86_400_000);
      const key = instant.toISOString().slice(0, 10);
      const count = counts.get(key) ?? 0;
      return <li key={key} aria-current={index === 0 ? "date" : undefined}>
        <span>{weekday.format(instant)}</span><strong>{monthDay.format(instant)}</strong>
        {count ? <small aria-label={`${count} bookings`}>{count}</small> : null}
      </li>;
    })}
  </ol>;
}

function Slide({ frame, active, snapshot, moment, clockText, photoSrc }: {
  frame: TvFrame; active: boolean; snapshot: TvSnapshot; moment: Date; clockText: string; photoSrc: string | null | undefined;
}) {
  const empty = snapshot.calendarUnavailable ? "The calendar is reconnecting…" : "Nothing on the calendar.";
  const picture = snapshot.photos[frame.photoIndex];
  const agendaPages = Math.max(1, Math.ceil(snapshot.bookings.length / pageSize));
  const agendaIndex = wrap(frame.cycle, agendaPages);
  const todayBookings = frame.kind === "dashboard" ? snapshot.bookings.filter(item => item.day === snapshot.today) : [];
  return <div className={styles.slide} data-slide={frame.kind} data-slide-active={active} aria-hidden={active ? undefined : true} inert={!active}>
    {frame.kind === "dashboard" ? <div className={styles.split}>
      <div className={styles.feature}><Photo key={photoSrc ?? picture?.id ?? "empty"} item={picture} src={photoSrc} /></div>
      <section className={styles.today}>
        <span className={styles.sectionTag}>Today in Brisbane</span>
        <h1 className={styles.dashboardTime}>{clockText}</h1>
        <p className={styles.todayDate}>{date.format(moment)}</p>
        <Agenda condensed bookings={todayBookings.slice(0, 4)} empty={empty} />
        {todayBookings.length > 4 ? <p className={styles.more}>+{todayBookings.length - 4} more in the agenda</p> : null}
      </section>
    </div> : frame.kind === "agenda" ? <section className={styles.week}>
      <div className={styles.weekHeading}><h1>Week ahead</h1><span>{day.format(dateTime(snapshot.today))}{agendaPages > 1 ? ` · ${agendaIndex + 1} / ${agendaPages}` : ""}</span></div>
      <WeekRibbon snapshot={snapshot} />
      <Agenda bookings={snapshot.bookings.slice(agendaIndex * pageSize, (agendaIndex + 1) * pageSize)} empty={empty} />
    </section> : frame.kind === "photos" ? <div className={styles.gallery}><Photo key={photoSrc ?? picture?.id ?? "empty"} item={picture} src={photoSrc} /></div>
    : <section className={styles.clock}><span>Brisbane</span><h1>{clockText}</h1><p>{date.format(moment)}</p></section>}
  </div>;
}

export function DiningRoomDisplay() {
  const [state, setState] = useState<{ status: "starting" | "locked" } | { status: "open"; snapshot: TvSnapshot }>({ status: "starting" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);
  const [stale, setStale] = useState(false);
  const refreshTask = useRef<{ controller: AbortController; promise: Promise<void> } | null>(null);
  const refreshBlocked = useRef(false);

  const lighting = now ? getTvLighting(now) : undefined;
  const overnight = now ? getOvernightWindow(now) : null;
  const lightingProps = {
    "data-tv-theme": lighting?.theme,
    style: lighting ? { "--tv-dim": lighting.dim } as CSSProperties : undefined,
  };
  const snapshot = state.status === "open" ? state.snapshot : null;
  const slides = snapshot?.slides.filter(id => id !== "photos" || snapshot.photos.length > 0) ?? [];
  if (!slides.length && snapshot) slides.push("clock");
  const photoCount = snapshot?.photos.length ?? 0;
  const currentFrame = frameAt(position, slides, photoCount);
  const nextFrame = frameAt(position + 1, slides, photoCount);
  const { kind: active, cycle } = currentFrame;
  const hasNextFrame = slides.length > 1 || (usesPhoto(active) && photoCount > 1)
    || (active === "agenda" && (snapshot?.bookings.length ?? 0) > pageSize);
  const { src: photoSrc, upcomingSrc, clear: clearPhotoCache } = useTvPhoto(overnight ? undefined : snapshot?.photos, currentFrame.photoIndex,
    hasNextFrame && usesPhoto(nextFrame.kind) ? nextFrame.photoIndex : undefined);

  const cancelRefresh = useCallback(() => {
    const task = refreshTask.current;
    refreshTask.current = null;
    task?.controller.abort();
  }, []);

  const refresh = useCallback(() => {
    if (refreshBlocked.current) return Promise.resolve();
    if (refreshTask.current) return refreshTask.current.promise;
    const controller = new AbortController();
    const isCurrent = () => refreshTask.current?.controller === controller;
    const promise = Promise.resolve().then(async () => {
      if (!isCurrent()) return;
      const timeout = window.setTimeout(() => controller.abort(), TV_REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(TV_API_PATH, { cache: "no-store", signal: controller.signal });
        if (!isCurrent()) return;
        if (response.status === 401 || response.status === 403) {
          refreshBlocked.current = true;
          clearPhotoCache();
          setState({ status: "locked" });
          setPosition(0);
          setStale(false);
        } else if (response.ok) {
          const snapshot: TvSnapshot = await response.json();
          if (!isCurrent()) return;
          setState({ status: "open", snapshot });
          setStale(false);
        } else throw new Error();
      } catch {
        if (!isCurrent()) return;
        setState(current => current.status === "starting" ? { status: "locked" } : current);
        setStale(true);
      } finally {
        window.clearTimeout(timeout);
        if (isCurrent()) refreshTask.current = null;
      }
    });
    refreshTask.current = { controller, promise };
    return promise;
  }, [clearPhotoCache]);

  useEffect(() => {
    const update = () => { setNow(new Date()); };
    update();
    const clock = window.setInterval(update, 10_000);
    const reconnect = () => { void refresh(); };
    reconnect();
    const poll = window.setInterval(reconnect, refreshMs);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("online", reconnect);
    return () => {
      cancelRefresh();
      window.clearInterval(clock);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("online", reconnect);
    };
  }, [cancelRefresh, refresh]);

  const duration = snapshot && hasNextFrame && !overnight ? snapshot.seconds * 1000 : 0;
  useEffect(() => {
    if (!duration || paused) return;
    const timer = window.setTimeout(() => setPosition(value => value + 1), duration);
    return () => window.clearTimeout(timer);
  }, [duration, paused, position]);

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), TV_REQUEST_TIMEOUT_MS);
    setSubmitting(true); setError("");
    try {
      const response = await fetch(TV_API_PATH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }), signal: controller.signal });
      if (!response.ok) throw new Error((await response.json()).error || "Try again.");
      cancelRefresh();
      refreshBlocked.current = false;
      await refresh();
    } catch (failure) { setError(!controller.signal.aborted && failure instanceof Error ? failure.message : "Unable to connect. Try again."); }
    finally { window.clearTimeout(timeout); setSubmitting(false); }
  }

  async function lock() {
    refreshBlocked.current = true;
    cancelRefresh();
    clearPhotoCache();
    setState({ status: "locked" }); setError(""); setPosition(0); setPaused(false); setStale(false);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), TV_REQUEST_TIMEOUT_MS);
    setSubmitting(true);
    try {
      const response = await fetch(TV_API_PATH, { method: "DELETE", signal: controller.signal });
      if (!response.ok) throw new Error();
    } catch { setError("Display hidden. The TV could not finish signing out while offline."); }
    finally { window.clearTimeout(timeout); setSubmitting(false); }
  }

  if (!snapshot) return <main className={`${styles.tv} ${styles.lockScreen}`} {...lightingProps}>
    <form className={styles.unlock} onSubmit={unlock}>
      <div className={styles.unlockIcon}><Monitor aria-hidden="true" /></div>
      <h1>Dining Room TV</h1>
      <p>{state.status === "starting" ? "Checking your display…" : "Enter the TV password to open your display."}</p>
      {state.status === "locked" ? <>
        <label htmlFor="tv-password">Display password</label>
        <input id="tv-password" name="password" type="password" autoComplete="current-password" required maxLength={128} />
        <button type="submit" disabled={submitting}><LockKeyhole size={17} aria-hidden="true" />{submitting ? "Unlocking…" : "Unlock display"}</button>
      </> : null}
      {error || stale ? <p role="status" className={styles.notice}>{error || "The display can’t connect. It will retry automatically."}</p> : null}
    </form>
  </main>;

  if (now && overnight) return <main className={`${styles.tv} ${vigilStyles.shell}`} data-view="vigil" {...lightingProps} data-tv-theme="dark">
    <VigilScreen now={now} sunrise={overnight.sunrise} onFullscreen={toggleFullscreen} onLock={() => void lock()} />
  </main>;

  const moment = now ?? dateTime(snapshot.today);
  const clockText = now ? time.format(now) : "–:––";
  return <main className={styles.tv} data-view={active} {...lightingProps}
    onKeyDown={event => {
      if (event.target !== event.currentTarget) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        setPosition(value => value + (event.key === "ArrowLeft" ? -1 : 1));
      }
    }} tabIndex={-1}>
    <header className={styles.mast}><span>Dining Room TV</span><span suppressHydrationWarning>{date.format(moment)} <b>{clockText}</b></span></header>
    <div className={styles.stage}>
      {/* The next frame retains its key and image when it becomes visible. */}
      <Slide key={currentFrame.position} frame={currentFrame} active snapshot={snapshot} moment={moment} clockText={clockText} photoSrc={photoSrc} />
      {hasNextFrame ? <Slide key={nextFrame.position} frame={nextFrame} active={false} snapshot={snapshot} moment={moment} clockText={clockText} photoSrc={upcomingSrc} /> : null}
    </div>
    {snapshot.spotifyEnabled ? <NowPlaying /> : null}
    <footer className={styles.controls}>
      <span>{stale ? "Reconnecting…" : TV_SLIDES.find(slide => slide.id === active)?.name}</span>
      <nav aria-label="Display slides" className={styles.dots}>{slides.map((slide, i) => <button key={slide} type="button"
        aria-label={TV_SLIDES.find(item => item.id === slide)?.name} aria-current={active === slide ? "true" : undefined}
        onClick={() => setPosition(cycle * slides.length + i)} />)}</nav>
      <div className={styles.tools}>
        <button aria-label="Previous slide" title="Previous slide" type="button" onClick={() => setPosition(value => value - 1)}><ChevronLeft /></button>
        <button aria-label={paused ? "Play slideshow" : "Pause slideshow"} title={paused ? "Play slideshow" : "Pause slideshow"} type="button" onClick={() => setPaused(value => !value)}>{paused ? <Play /> : <Pause />}</button>
        <button aria-label="Next slide" title="Next slide" type="button" onClick={() => setPosition(value => value + 1)}><ChevronRight /></button>
        <button aria-label="Toggle full screen" title="Toggle full screen" type="button" onClick={toggleFullscreen}><Maximize /></button>
        <button aria-label="Lock display" title="Lock display" type="button" onClick={() => void lock()}><LockKeyhole /></button>
      </div>
    </footer>
  </main>;
}
