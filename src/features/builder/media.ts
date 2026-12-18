/**
 * Validation and thumbnail capture for files the user imports.
 * Files are checked by actually decoding them, not by trusting the
 * extension: a renamed or corrupt file is rejected with a clear message.
 */

export const MAX_VISUAL_BYTES = 2 * 1024 ** 3;
export const WARN_VISUAL_BYTES = 300 * 1024 ** 2;
export const MAX_AUDIO_BYTES = 200 * 1024 ** 2;
export const MAX_AUDIO_LAYERS = 4;

export const VISUAL_ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm,video/ogg,video/quicktime';
export const AUDIO_ACCEPT = 'audio/*,.mp3,.m4a,.aac,.ogg,.oga,.opus,.wav,.flac,.webm';

export class MediaError extends Error {}

export function visualKind(file: File): 'image' | 'video' {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  throw new MediaError(`“${file.name}” isn’t an image or video file.`);
}

/** Check there's room before writing a large file into IndexedDB. */
export async function ensureRoom(bytes: number) {
  const est = await navigator.storage?.estimate?.().catch(() => null);
  if (!est?.quota) return;
  const free = est.quota - (est.usage ?? 0);
  if (bytes * 1.1 > free) throw new MediaError(`Not enough storage: this file needs about ${Math.ceil(bytes / 1024 ** 2)} MB and the browser has ${Math.floor(free / 1024 ** 2)} MB left for this app.`);
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new MediaError(message)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e instanceof Error ? e : new MediaError(String(e)));
      },
    );
  });
}

function once(target: EventTarget, ok: string, fail = 'error'): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      target.removeEventListener(ok, done);
      target.removeEventListener(fail, bad);
      resolve();
    };
    const bad = () => {
      target.removeEventListener(ok, done);
      target.removeEventListener(fail, bad);
      reject(new MediaError('decode'));
    };
    target.addEventListener(ok, done);
    target.addEventListener(fail, bad);
  });
}

export interface VisualProbe {
  width: number;
  height: number;
  /** Seconds; 0 for images. */
  duration: number;
}

/** Load a video far enough to know it plays here. The caller revokes nothing: we do. */
async function openVideo(blob: Blob, name: string): Promise<{ v: HTMLVideoElement; done: () => void }> {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  const done = () => {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  };
  try {
    await withTimeout(once(v, 'loadeddata'), 15000, `“${name}” took too long to open.`);
  } catch (err) {
    done();
    if (err instanceof MediaError && err.message !== 'decode') throw err;
    throw new MediaError(`This browser can’t play “${name}”. Try an MP4 (H.264) or WebM file.`);
  }
  if (!v.videoWidth || !v.videoHeight) {
    done();
    throw new MediaError(`“${name}” has no video track this browser can show.`);
  }
  return { v, done };
}

export async function probeVisual(file: Blob, name: string, kind: 'image' | 'video'): Promise<VisualProbe> {
  if (kind === 'image') {
    const bmp = await createImageBitmap(file).catch(() => {
      throw new MediaError(`“${name}” couldn’t be read as an image. It may be damaged or in an unsupported format.`);
    });
    const r = { width: bmp.width, height: bmp.height, duration: 0 };
    bmp.close();
    return r;
  }
  const { v, done } = await openVideo(file, name);
  const r = { width: v.videoWidth, height: v.videoHeight, duration: Number.isFinite(v.duration) ? v.duration : 0 };
  done();
  return r;
}

const THUMB_W = 640;
const THUMB_H = 360;

function drawCover(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number) {
  const s = Math.max(THUMB_W / sw, THUMB_H / sh);
  const w = sw * s;
  const h = sh * s;
  ctx.drawImage(src, (THUMB_W - w) / 2, (THUMB_H - h) / 2, w, h);
}

function canvasBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new MediaError('The thumbnail couldn’t be created.'))), 'image/webp', 0.82),
  );
}

/** A 640×360 cover-cropped thumbnail. For video, from the frame at `at` seconds. */
export async function captureThumbnail(file: Blob, name: string, kind: 'image' | 'video', at = 1): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = THUMB_W;
  c.height = THUMB_H;
  const ctx = c.getContext('2d');
  if (!ctx) throw new MediaError('The thumbnail couldn’t be created.');
  if (kind === 'image') {
    const bmp = await createImageBitmap(file);
    drawCover(ctx, bmp, bmp.width, bmp.height);
    bmp.close();
  } else {
    const { v, done } = await openVideo(file, name);
    try {
      const target = Math.max(0, Math.min(at, (Number.isFinite(v.duration) ? v.duration : at) - 0.05));
      if (Math.abs(v.currentTime - target) > 0.01) {
        v.currentTime = target;
        await withTimeout(once(v, 'seeked'), 8000, 'Seeking the video for a thumbnail took too long.');
      }
      drawCover(ctx, v, v.videoWidth, v.videoHeight);
    } finally {
      done();
    }
  }
  return canvasBlob(c);
}

/** Decode an audio file fully to prove it plays. Returns its length in seconds. */
export async function probeAudio(file: Blob, name: string): Promise<number> {
  const Ctx = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Ctx) throw new MediaError('This browser can’t decode audio.');
  const ctx = new Ctx(1, 1, 44100);
  const buf = await file.arrayBuffer();
  try {
    const audio = await ctx.decodeAudioData(buf);
    if (audio.duration < 0.5) throw new MediaError(`“${name}” is too short to loop (under half a second).`);
    return audio.duration;
  } catch (err) {
    if (err instanceof MediaError) throw err;
    throw new MediaError(`“${name}” couldn’t be decoded as audio. Try MP3, M4A, OGG or WAV.`);
  }
}
