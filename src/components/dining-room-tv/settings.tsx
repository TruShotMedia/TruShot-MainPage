"use client";

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Copy, ImagePlus, LockKeyhole, Save, Trash2 } from "lucide-react";
import { TV_DEFAULTS, TV_PATH, TV_SLIDES, tvPhotoUrl, type TvPhoto, type TvPreferences } from "@/lib/dining-room-tv";
import styles from "./settings.module.css";

const endpoint = "/api/admin/dining-room-tv";
type Initial = { preferences: TvPreferences; configured: boolean; hasPassword: boolean; photos: TvPhoto[] };

async function request(body?: FormData | object, signal?: AbortSignal) {
  const response = await fetch(endpoint, {
    cache: "no-store", signal, ...(body ? {
      method: "POST", headers: body instanceof FormData ? undefined : { "Content-Type": "application/json" },
      body: body instanceof FormData ? body : JSON.stringify(body),
    } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The display settings could not be updated.");
  return result;
}

export function DiningRoomTvSettings() {
  const [loaded, setLoaded] = useState<Initial | null>(null);
  const [preferences, setPreferences] = useState<TvPreferences>(TV_DEFAULTS);
  const [photos, setPhotos] = useState<TvPhoto[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingPassword, setEditingPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result: Initial = await request(undefined, signal);
      setLoaded(result); setPreferences(result.preferences); setPhotos(result.photos); setNotice("");
    } catch (error) { if (!signal?.aborted) setNotice(error instanceof Error ? error.message : "Could not load settings."); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  function patch(patch: Partial<TvPreferences>) { setPreferences(current => ({ ...current, ...patch })); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setNotice("");
    try {
      const result = await request({ preferences });
      setLoaded(current => current ? { ...current, preferences, configured: true, hasPassword: result.hasPassword } : current);
      setNotice("Settings saved. An active TV picks up changes automatically.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save settings."); }
    finally { setSaving(false); }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    setSavingPassword(true); setNotice("");
    try {
      await request({ action: "set-password", password });
      setLoaded(current => current ? { ...current, hasPassword: true, configured: true } : current);
      setEditingPassword(false);
      setNotice(loaded?.hasPassword ? "TV password changed. Unlock the display with the new password." : "TV password saved. You can now enable the display.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save the TV password."); }
    finally { setSavingPassword(false); }
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    setBusy(true); setNotice("");
    let added = 0;
    const failures: string[] = [];
    try {
      const { prepareDiningTvPhoto } = await import("@/lib/prepare-dining-tv-photo");
      for (const [index, file] of files.entries()) {
        const prefix = `Photo ${index + 1} of ${files.length}`;
        try {
          const photo = await prepareDiningTvPhoto(file, message => setNotice(`${prefix}: ${message}`));
          const body = new FormData();
          body.set("label", file.name);
          body.set("photo", photo);
          setNotice(`${prefix}: Uploading…`);
          const result: { photo: TvPhoto } = await request(body);
          setPhotos(current => [...current, result.photo]);
          added++;
        } catch (error) { failures.push(`${file.name}: ${error instanceof Error ? error.message : "Upload failed."}`); }
      }
    } catch { failures.push("Photo preparation couldn’t start. Reload and try again."); }
    finally {
      setBusy(false);
      setNotice([`${added} ${added === 1 ? "photo" : "photos"} added.`, ...failures].join(" "));
    }
  }

  async function changePhoto(photo: TvPhoto, remove = false) {
    if (remove && !window.confirm(`Remove “${photo.label}” from Dining Room TV? You'll need to upload it again to restore it.`)) return;
    setBusy(true);
    try {
      await request({ action: remove ? "remove-photo" : "toggle-photo", id: photo.id, enabled: !photo.enabled });
      setPhotos(current => remove ? current.filter(item => item.id !== photo.id) : current.map(item => item.id === photo.id ? { ...item, enabled: !item.enabled } : item));
      setNotice(remove ? "Photo removed from the display library." : photo.enabled ? "Photo hidden on the display." : "Photo included in the slideshow.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not update this photo."); }
    finally { setBusy(false); }
  }

  if (!loaded) return <div className={`admin-card ${styles.panel}`} role="status">
    <p>{notice || "Loading display settings…"}</p>{notice ? <button className={styles.secondary} type="button" onClick={() => void load()}>Try again</button> : null}
  </div>;

  return <div className={styles.config}>
    <div className={styles.address}>
      <div><strong>{loaded.preferences.enabled ? "Display enabled" : "Display paused"}</strong><p>Open this address in your TV’s kiosk browser.</p><code>{TV_PATH}</code></div>
      <button className={styles.secondary} type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(new URL(TV_PATH, window.location.origin).href); setNotice("TV address copied."); }
        catch { setNotice("Couldn’t copy the address. Open the display and copy it from your browser."); }
      }}><Copy size={15} /> Copy address</button>
    </div>
    <p role="status" aria-live="polite" className={styles.notice}>{notice}</p>
    <section className={`admin-card ${styles.panel}`}>
      <div className={styles.libraryHeading}>
        <div><h2>TV password</h2><p>{loaded.hasPassword ? "Password set. You don’t need to re-enter it to save display settings." : "Set a password before enabling the display."}</p></div>
        {loaded.hasPassword ? <button className={styles.secondary} type="button" disabled={savingPassword}
          aria-expanded={editingPassword} aria-controls="tv-password-form" onClick={() => setEditingPassword(value => !value)}>
          <LockKeyhole size={15} />{editingPassword ? "Cancel" : "Change password"}
        </button> : null}
      </div>
      {editingPassword || !loaded.hasPassword ? <form id="tv-password-form" className={styles.password} onSubmit={savePassword}>
        <label className={styles.field}><strong>{loaded.hasPassword ? "New TV password" : "Set TV password"}</strong>
          <input type="password" name="password" autoComplete="new-password" required minLength={12} maxLength={128} placeholder="At least 12 characters" />
          <small>Changing the password signs out existing displays.</small>
        </label>
        <button className={styles.primary} type="submit" disabled={savingPassword || saving}><Save size={16} />{savingPassword ? "Saving password…" : "Save TV password"}</button>
      </form> : null}
    </section>
    <form className={styles.settings} onSubmit={save}>
      <section className={`admin-card ${styles.panel}`}>
        <h2>Access &amp; calendar</h2>
        <label className={styles.check}><input checked={preferences.enabled} onChange={event => patch({ enabled: event.target.checked })} type="checkbox" />
          <span><strong>Enable the TV display</strong><small>Turn off access to lock every TV using this address.</small></span></label>
        <label className={styles.check}><input checked={preferences.showTitles} onChange={event => patch({ showTitles: event.target.checked })} type="checkbox" />
          <span><strong>Show booking titles and clients</strong><small>Turn this off to display only booking types and times.</small></span></label>
        <label className={styles.check}><input checked={preferences.includeOutlook} onChange={event => patch({ includeOutlook: event.target.checked })} type="checkbox" />
          <span><strong>Include the videographer’s private Outlook events</strong><small>Off by default. Event titles will be visible to anyone in the room when titles are shown.</small></span></label>
        <p className={styles.help}>The display never shows briefs, notes, attachments or meeting links.</p>
      </section>
      <section className={`admin-card ${styles.panel}`}>
        <h2>Slide rotation</h2>
        {TV_SLIDES.map(slide => <label key={slide.id} className={styles.check}>
          <input type="checkbox" checked={preferences.slides.includes(slide.id)} onChange={event => {
            const slides = event.target.checked ? [...preferences.slides, slide.id] : preferences.slides.filter(id => id !== slide.id);
            patch({ slides: TV_SLIDES.map(item => item.id).filter(id => slides.includes(id)) });
          }} /><span><strong>{slide.name}</strong><small>{slide.summary}</small></span>
        </label>)}
        <label className={styles.field}><strong>Seconds per slide</strong>
          <input type="number" min={10} max={120} step={1} required value={preferences.seconds || ""} onChange={event => patch({ seconds: Number(event.target.value) })} />
        </label>
      </section>
      <button className={styles.primary} type="submit" disabled={saving || savingPassword || !preferences.slides.length}><Save size={16} />{saving ? "Saving…" : "Save display settings"}</button>
    </form>
    <section className={`admin-card ${styles.panel} ${styles.library}`}>
      <div className={styles.libraryHeading}>
        <div><h2>Photo library</h2><p>Add JPEG, PNG, WebP or iPhone HEIC/HEIF photos. Display copies keep the original framing at up to 4K.</p></div>
        <label className={styles.upload}><ImagePlus size={18} /><span>Add photos</span>
          <input type="file" aria-label="Add photos" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/gif,.heic,.heif,.jpg,.jpeg,.png,.webp" multiple disabled={!loaded.configured || busy} onChange={event => void upload(event)} /></label>
      </div>
      {!loaded.configured ? <p>Save display settings before adding photos.</p> : photos.length ? <ul className={styles.grid}>
        {photos.map(photo => <li key={photo.id}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Owner-only photo URL must not be sent to an image optimizer. */}
          <img src={`${tvPhotoUrl(photo.id)}?preview=1`} alt="" width={photo.width} height={photo.height} loading="lazy" />
          <strong title={photo.label}>{photo.label}</strong><small>{photo.width} × {photo.height}</small>
          <div><label><input type="checkbox" checked={photo.enabled} disabled={busy} onChange={() => void changePhoto(photo)} /> On TV</label>
            <button className={styles.secondary} type="button" disabled={busy} onClick={() => void changePhoto(photo, true)} aria-label={`Remove ${photo.label}`}><Trash2 size={15} /></button></div>
        </li>)}
      </ul> : <p>No photos yet. Add a few favourites to start the gallery.</p>}
    </section>
  </div>;
}
