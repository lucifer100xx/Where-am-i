import { create } from 'zustand';
import type { QualityPreference, SceneDefinition, VideoQuality, VideoSource } from '@/data/types';
import { VIDEO_QUALITIES } from '@/data/types';
import { getScene } from '@/data/registry';
import { db, isQuotaError, type DownloadFileRecord, type DownloadRecord } from '@/lib/idb';

export const MEDIA_CACHE = 'we-media-v1';
export const THUMB_CACHE = 'we-thumbs-v1';
const CHUNK = 1024 * 1024;

export type DownloadStatus = 'none' | 'downloading' | 'paused' | 'verifying' | 'complete' | 'error';

export interface DownloadItem {
  sceneId: string;
  status: DownloadStatus;
  received: number;
  total: number;
  quality?: string;
  error?: string;
}

export interface StorageInfo {
  usage: number;
  quota: number;
  persisted: boolean;
  supported: boolean;
}

interface DownloadState {
  items: Record<string, DownloadItem>;
  storage: StorageInfo;
  ready: boolean;
}

export const useDownloads = create<DownloadState>()(() => ({
  items: {},
  storage: { usage: 0, quota: 0, persisted: false, supported: false },
  ready: false,
}));

const setItem = (id: string, patch: Partial<DownloadItem>) =>
  useDownloads.setState((s) => {
    const prev = s.items[id] ?? { sceneId: id, status: 'none' as const, received: 0, total: 0 };
    return { items: { ...s.items, [id]: { ...prev, ...patch } } };
  });

const controllers = new Map<string, AbortController>();

export const cachesSupported = () => typeof caches !== 'undefined';

const abs = (src: string) => new URL(src, location.origin).href;

let probe: HTMLVideoElement | null = null;
export function canPlay(type: string): boolean {
  if (typeof document === 'undefined') return false;
  probe ??= document.createElement('video');
  return probe.canPlayType(type) !== '';
}

/**
 * Choose the video source to play or download: the requested quality if the
 * browser can decode it, otherwise the nearest lower one, otherwise the nearest.
 */
export function pickSource(sources: VideoSource[], quality: QualityPreference, fallback: VideoQuality, playable = canPlay): VideoSource | null {
  const ok = sources.filter((s) => playable(s.type));
  if (!ok.length) return null;
  const want = quality === 'auto' ? fallback : quality;
  const rank = (q: VideoQuality) => VIDEO_QUALITIES.indexOf(q);
  const target = rank(want);
  const sorted = [...ok].sort((a, b) => rank(b.quality) - rank(a.quality));
  return sorted.find((s) => rank(s.quality) <= target) ?? sorted[sorted.length - 1] ?? null;
}

export function sceneVideoSources(scene: SceneDefinition): VideoSource[] {
  const v = scene.video?.find((x) => x.time === scene.time.default) ?? scene.video?.[0];
  return v?.sources ?? [];
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function refreshStorage() {
  const supported = !!navigator.storage?.estimate;
  if (!supported) {
    useDownloads.setState({ storage: { usage: 0, quota: 0, persisted: false, supported: false } });
    return;
  }
  const est = await navigator.storage.estimate();
  const persisted = (await navigator.storage.persisted?.()) ?? false;
  useDownloads.setState({ storage: { usage: est.usage ?? 0, quota: est.quota ?? 0, persisted, supported } });
}

export async function requestPersistence(): Promise<boolean> {
  const ok = (await navigator.storage?.persist?.()) ?? false;
  await refreshStorage();
  return ok;
}

const chunkKey = (url: string, i: number) => `${url}#${i}`;

async function deleteChunks(file: DownloadFileRecord) {
  const d = await db();
  const tx = d.transaction('chunks', 'readwrite');
  for (let i = 0; i < Math.max(file.chunks, Math.ceil(file.bytes / CHUNK) + 1); i++) void tx.store.delete(chunkKey(file.url, i));
  await tx.done;
}

async function saveRecord(r: DownloadRecord) {
  r.updatedAt = Date.now();
  await (await db()).put('downloads', r);
}

/** Fetch one file into IndexedDB chunks, resuming from where it stopped. */
async function fetchFile(rec: DownloadRecord, file: DownloadFileRecord, signal: AbortSignal, onProgress: () => void) {
  const d = await db();
  while (file.received < file.bytes) {
    const start = file.received;
    const end = Math.min(file.bytes, start + CHUNK) - 1;
    const res = await fetch(file.url, { headers: { Range: `bytes=${start}-${end}` }, signal, cache: 'no-store' });
    if (res.status === 206) {
      const buf = await res.arrayBuffer();
      if (buf.byteLength === 0) throw new Error('The server sent an empty response.');
      await d.put('chunks', buf, chunkKey(file.url, file.chunks));
      file.chunks += 1;
      file.received += buf.byteLength;
      await saveRecord(rec);
      onProgress();
      continue;
    }
    if (res.status === 200) {
      // No range support: stream the whole file; resuming restarts it.
      await deleteChunks(file);
      file.chunks = 0;
      file.received = 0;
      const reader = res.body?.getReader();
      if (!reader) throw new Error('Streaming downloads are not supported here.');
      const parts: Uint8Array[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        file.received += value.byteLength;
        onProgress();
      }
      const all = new Blob(parts as BlobPart[]);
      await d.put('chunks', await all.arrayBuffer(), chunkKey(file.url, 0));
      file.chunks = 1;
      await saveRecord(rec);
      return;
    }
    throw new Error(`Download failed (HTTP ${res.status}).`);
  }
}

async function assemble(file: DownloadFileRecord): Promise<Blob> {
  const d = await db();
  const parts: ArrayBuffer[] = [];
  for (let i = 0; i < file.chunks; i++) {
    const c = await d.get('chunks', chunkKey(file.url, i));
    if (!c) throw new Error('Part of the download is missing. Please download again.');
    parts.push(c);
  }
  return new Blob(parts, { type: file.type });
}

function progress(rec: DownloadRecord) {
  return rec.files.reduce((s, f) => s + (f.verified ? f.bytes : f.received), 0);
}

/** Download a scene's media for offline use. Only marks it complete after checksum verification. */
export async function startDownload(sceneId: string, quality: QualityPreference, fallback: VideoQuality) {
  const scene = getScene(sceneId);
  if (!scene) return;
  if (!cachesSupported()) {
    setItem(sceneId, { status: 'error', error: 'This browser does not support offline storage.' });
    return;
  }
  const existing = controllers.get(sceneId);
  if (existing) return;

  const d = await db();
  let rec = await d.get('downloads', sceneId);
  if (!rec) {
    const src = pickSource(sceneVideoSources(scene), quality, fallback);
    if (!src) {
      setItem(sceneId, { status: 'error', error: scene.video ? "This browser can't play this scene's video format." : 'This scene is rendered live and needs no download.' });
      return;
    }
    rec = {
      sceneId,
      quality: src.quality,
      status: 'partial',
      bytes: src.bytes,
      updatedAt: Date.now(),
      files: [{ url: abs(src.src), bytes: src.bytes, sha256: src.sha256, type: src.type.split(';')[0] ?? 'video/mp4', verified: false, received: 0, chunks: 0 }],
    };
  }
  const total = rec.files.reduce((s, f) => s + f.bytes, 0);

  await refreshStorage();
  const { storage } = useDownloads.getState();
  const need = total - progress(rec);
  // Assembling needs a second copy briefly, so ask for twice the remaining size.
  if (storage.supported && storage.quota > 0 && storage.quota - storage.usage < need * 2 + 5 * 1024 * 1024) {
    setItem(sceneId, { status: 'error', total, error: 'Not enough storage space. Free some space in Settings → Offline storage.' });
    return;
  }

  const ctrl = new AbortController();
  controllers.set(sceneId, ctrl);
  setItem(sceneId, { status: 'downloading', total, received: progress(rec), quality: rec.quality, error: undefined });
  await saveRecord(rec);
  try {
    const cache = await caches.open(MEDIA_CACHE);
    for (const file of rec.files) {
      if (file.verified) continue;
      await fetchFile(rec, file, ctrl.signal, () => setItem(sceneId, { received: progress(rec!) }));
      setItem(sceneId, { status: 'verifying' });
      const blob = await assemble(file);
      const hash = await sha256Hex(await blob.arrayBuffer());
      if (blob.size !== file.bytes || hash !== file.sha256) {
        await deleteChunks(file);
        file.received = 0;
        file.chunks = 0;
        await saveRecord(rec);
        throw new Error('The downloaded file failed verification and was discarded. Try again.');
      }
      await cache.put(file.url, new Response(blob, { headers: { 'Content-Type': file.type, 'Content-Length': String(blob.size) } }));
      file.verified = true;
      await deleteChunks(file);
      file.chunks = 0;
      await saveRecord(rec);
    }
    rec.status = 'complete';
    await saveRecord(rec);
    setItem(sceneId, { status: 'complete', received: total });
  } catch (err) {
    if (ctrl.signal.aborted) {
      setItem(sceneId, { status: 'paused' });
    } else {
      const msg = isQuotaError(err)
        ? 'Storage is full. Free some space in Settings → Offline storage.'
        : !navigator.onLine
          ? 'You went offline. Resume when you are back online.'
          : err instanceof Error
            ? err.message
            : 'Download failed.';
      setItem(sceneId, { status: 'error', error: msg });
    }
  } finally {
    controllers.delete(sceneId);
    void refreshStorage();
  }
}

export function pauseDownload(sceneId: string) {
  controllers.get(sceneId)?.abort();
}

export async function removeDownload(sceneId: string) {
  controllers.get(sceneId)?.abort();
  const d = await db();
  const rec = await d.get('downloads', sceneId);
  if (rec) {
    if (cachesSupported()) {
      const cache = await caches.open(MEDIA_CACHE);
      await Promise.all(rec.files.map((f) => cache.delete(f.url)));
    }
    await Promise.all(rec.files.map(deleteChunks));
    await d.delete('downloads', sceneId);
  }
  useDownloads.setState((s) => {
    const items = { ...s.items };
    delete items[sceneId];
    return { items };
  });
  void refreshStorage();
}

/** Remove every downloaded scene and cached thumbnail. Settings and custom scenes are kept. */
export async function clearMediaCache() {
  const d = await db();
  for (const key of await d.getAllKeys('downloads')) await removeDownload(key);
  await d.clear('chunks');
  if (cachesSupported()) {
    await caches.delete(MEDIA_CACHE);
    await caches.delete(THUMB_CACHE);
  }
  await refreshStorage();
}

/**
 * On startup, trust nothing: a scene counts as downloaded only if every file
 * is still present in Cache Storage with the expected size.
 */
export async function reconcileDownloads() {
  try {
    const d = await db();
    const recs = await d.getAll('downloads');
    const cache = cachesSupported() ? await caches.open(MEDIA_CACHE) : null;
    const items: Record<string, DownloadItem> = {};
    for (const rec of recs) {
      const total = rec.files.reduce((s, f) => s + f.bytes, 0);
      let intact = !!cache;
      if (cache) {
        for (const f of rec.files.filter((x) => x.verified)) {
          const hit = await cache.match(f.url);
          const len = Number(hit?.headers.get('Content-Length') ?? -1);
          if (!hit || (len >= 0 && len !== f.bytes)) {
            f.verified = false;
            f.received = 0;
            f.chunks = 0;
            intact = false;
          }
        }
      }
      if (rec.status === 'complete' && intact) {
        items[rec.sceneId] = { sceneId: rec.sceneId, status: 'complete', received: total, total, quality: rec.quality };
      } else {
        rec.status = 'partial';
        await saveRecord(rec);
        items[rec.sceneId] = { sceneId: rec.sceneId, status: 'paused', received: progress(rec), total, quality: rec.quality };
      }
    }
    useDownloads.setState({ items, ready: true });
  } catch {
    useDownloads.setState({ ready: true });
  }
  void refreshStorage();
}

/**
 * Resolve a media URL for playback: a blob URL from the offline cache when
 * the file was downloaded and verified, otherwise the network URL.
 * The caller must revoke blob URLs it receives.
 */
export async function resolveMediaUrl(src: string): Promise<{ url: string; offline: boolean }> {
  if (cachesSupported()) {
    try {
      const hit = await (await caches.open(MEDIA_CACHE)).match(abs(src));
      if (hit) return { url: URL.createObjectURL(await hit.blob()), offline: true };
    } catch {
      /* fall through to network */
    }
  }
  return { url: src, offline: false };
}
