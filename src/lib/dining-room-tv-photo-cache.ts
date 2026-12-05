import { TV_MAX_IMAGE_BYTES, tvPhotoUrl } from "./dining-room-tv";

export const TV_REQUEST_TIMEOUT_MS = 20_000;
const maxPhotos = 3;
type Pending = { controller: AbortController; promise: Promise<void> };

/** Only the current photo and its neighbours can occupy memory. No disk or service-worker cache. */
export class DiningRoomTvPhotoCache {
  private wanted = new Set<string>();
  private entries = new Map<string, string | null>();
  private pending = new Map<string, Pending>();
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  read(id?: string) {
    return id ? this.entries.get(id) : undefined;
  }

  private notify() {
    for (const listener of this.listeners) listener();
  }

  keep(ids: readonly (string | undefined)[]) {
    this.wanted = new Set([...new Set(ids.filter((id): id is string => Boolean(id)))].slice(0, maxPhotos));
    for (const [id, request] of this.pending) {
      if (this.wanted.has(id)) continue;
      this.pending.delete(id);
      request.controller.abort();
    }
    let changed = false;
    for (const [id, url] of this.entries) {
      if (this.wanted.has(id)) continue;
      if (url) URL.revokeObjectURL(url);
      this.entries.delete(id);
      changed = true;
    }
    if (changed) this.notify();
  }

  clear() { this.keep([]); }

  load(id?: string) {
    if (!id || !this.wanted.has(id) || this.entries.get(id)) return Promise.resolve();
    const existing = this.pending.get(id);
    if (existing) return existing.promise;
    const controller = new AbortController();
    const promise = Promise.resolve().then(() => controller.signal.aborted ? undefined : this.download(id, controller));
    this.pending.set(id, { controller, promise });
    return promise;
  }

  private async download(id: string, controller: AbortController) {
    const isCurrent = () => this.pending.get(id)?.controller === controller;
    const timeout = setTimeout(() => controller.abort(), TV_REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(tvPhotoUrl(id), { cache: "no-store", signal: controller.signal });
      if (!response.ok || Number(response.headers.get("content-length")) > TV_MAX_IMAGE_BYTES || response.headers.get("content-type") !== "image/jpeg") {
        void response.body?.cancel().catch(() => undefined);
        throw new Error("Photo unavailable");
      }
      const photo = await response.blob();
      if (!isCurrent() || controller.signal.aborted) return;
      if (!photo.size || photo.size > TV_MAX_IMAGE_BYTES) throw new Error("Invalid photo size");
      this.entries.set(id, URL.createObjectURL(photo));
      this.notify();
    } catch {
      if (!isCurrent()) return;
      // Errors are not cached as images: the next snapshot or visit can retry.
      this.entries.set(id, null);
      this.notify();
    } finally {
      clearTimeout(timeout);
      if (isCurrent()) this.pending.delete(id);
    }
  }
}
