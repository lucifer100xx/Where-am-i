import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { Blob as NodeBlob } from 'node:buffer';
import type { SceneDefinition, VideoSource } from '@/data/types';
import { useCustomScenes } from '@/store/custom';
import { db } from '@/lib/idb';
import { MEDIA_CACHE, pickSource, reconcileDownloads, removeDownload, resolveMediaUrl, startDownload, useDownloads } from './downloads';

const src = (quality: VideoSource['quality'], type = 'video/webm; codecs="vp9"'): VideoSource => ({ quality, type, src: `/m/${quality}`, bytes: 1, sha256: '' });

describe('pickSource', () => {
  const all = [src('480p'), src('720p'), src('1080p'), src('720p', 'video/mp4; codecs="avc1.4d401f"')];
  const webmOnly = (t: string) => t.startsWith('video/webm');

  it('takes the requested quality, or the nearest lower one', () => {
    expect(pickSource(all, '720p', '480p', webmOnly)?.quality).toBe('720p');
    expect(pickSource([src('480p'), src('1080p')], '720p', '480p', webmOnly)?.quality).toBe('480p');
    expect(pickSource(all, 'auto', '1080p', webmOnly)?.quality).toBe('1080p');
  });
  it('falls back to the lowest when nothing is low enough, and null when nothing plays', () => {
    expect(pickSource([src('1080p')], '480p', '480p', webmOnly)?.quality).toBe('1080p');
    expect(pickSource(all, 'auto', '720p', () => false)).toBeNull();
  });
  it('skips formats the browser cannot decode', () => {
    expect(pickSource(all, '720p', '720p', (t) => t.startsWith('video/mp4'))?.type).toContain('mp4');
  });
});

// --- download manager against a fake server and an in-memory Cache Storage ---

class MemoryCache {
  store = new Map<string, Response>();
  async put(url: string, res: Response) {
    this.store.set(url, res);
  }
  async match(url: string) {
    return this.store.get(url)?.clone();
  }
  async delete(url: string) {
    return this.store.delete(url);
  }
}
const cacheMap = new Map<string, MemoryCache>();
const fakeCaches = {
  open: async (name: string) => {
    if (!cacheMap.has(name)) cacheMap.set(name, new MemoryCache());
    return cacheMap.get(name)!;
  },
  delete: async (name: string) => cacheMap.delete(name),
};

const FILE = new Uint8Array(2.5 * 1024 * 1024).map((_, i) => (i * 31) % 251);
const HASH = createHash('sha256').update(FILE).digest('hex');

function scene(sha256 = HASH): SceneDefinition {
  return {
    id: 'test-scene',
    title: 'Test',
    category: 'nature',
    collection: 'custom',
    description: 'A test scene with a video loop for the download manager.',
    thumbnail: '/thumbs/x.webp',
    visual: { kind: 'procedural', recipe: 'forest-cabin' },
    video: [{ time: 'day', durationSec: 10, sources: [{ quality: '480p', src: '/media/test/480p.webm', type: 'video/webm; codecs="vp9"', bytes: FILE.byteLength, sha256 }] }],
    audio: { tracks: ['rain'], defaults: {} },
    time: { default: 'day', supported: ['day'] },
    weather: { supported: [], defaults: {} },
    license: { visuals: 'x', audio: 'x', attribution: 'x' },
    tags: [],
  };
}

let ranges: string[] = [];
let failAfter = Infinity;

beforeEach(async () => {
  ranges = [];
  failAfter = Infinity;
  cacheMap.clear();
  vi.stubGlobal('caches', fakeCaches);
  // jsdom's Blob can't be handed to Node's Response; browsers don't have this split.
  vi.stubGlobal('Blob', NodeBlob);
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      const range = new Headers(init?.headers).get('Range');
      if (!range) return new Response(FILE, { status: 200 });
      if (ranges.length >= failAfter) throw new TypeError('network down');
      ranges.push(range);
      const [a, b] = range.replace('bytes=', '').split('-').map(Number) as [number, number];
      return new Response(FILE.slice(a, b + 1), { status: 206 });
    }),
  );
  const d = await db();
  await Promise.all([d.clear('downloads'), d.clear('chunks')]);
  useDownloads.setState({ items: {} });
  useCustomScenes.setState({ scenes: [scene()] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('download manager', () => {
  it('downloads in ranged chunks, verifies, caches and plays from the cache', async () => {
    await startDownload('test-scene', 'auto', '480p');
    expect(ranges).toEqual(['bytes=0-1048575', 'bytes=1048576-2097151', 'bytes=2097152-2621439']);
    const item = useDownloads.getState().items['test-scene'];
    expect(item?.error).toBeUndefined();
    expect(item?.status).toBe('complete');
    expect(item?.received).toBe(FILE.byteLength);
    const cached = await (await fakeCaches.open(MEDIA_CACHE)).match(new URL('/media/test/480p.webm', location.origin).href);
    expect(cached).toBeDefined();

    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:cached' }));
    const res = await resolveMediaUrl('/media/test/480p.webm');
    expect(res).toEqual({ url: 'blob:cached', offline: true });
  });

  it('resumes from the last chunk after a network failure', async () => {
    failAfter = 1;
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    await startDownload('test-scene', 'auto', '480p');
    expect(useDownloads.getState().items['test-scene']?.status).toBe('error');
    expect(useDownloads.getState().items['test-scene']?.error).toMatch(/offline/);
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

    failAfter = Infinity;
    ranges = [];
    await startDownload('test-scene', 'auto', '480p');
    expect(ranges[0]).toBe('bytes=1048576-2097151');
    expect(useDownloads.getState().items['test-scene']?.status).toBe('complete');
  });

  it('rejects a file whose checksum does not match, and never marks it downloaded', async () => {
    useCustomScenes.setState({ scenes: [scene('0'.repeat(64))] });
    await startDownload('test-scene', 'auto', '480p');
    const item = useDownloads.getState().items['test-scene'];
    expect(item?.status).toBe('error');
    expect(item?.error).toMatch(/verification/);
    expect((await fakeCaches.open(MEDIA_CACHE)).store.size).toBe(0);
  });

  it('startup reconciliation demotes downloads whose cached file vanished', async () => {
    await startDownload('test-scene', 'auto', '480p');
    (await fakeCaches.open(MEDIA_CACHE)).store.clear();
    await reconcileDownloads();
    expect(useDownloads.getState().items['test-scene']?.status).toBe('paused');
  });

  it('remove deletes the cache entry and the record', async () => {
    await startDownload('test-scene', 'auto', '480p');
    await removeDownload('test-scene');
    expect(useDownloads.getState().items['test-scene']).toBeUndefined();
    expect((await fakeCaches.open(MEDIA_CACHE)).store.size).toBe(0);
    expect(await (await db()).get('downloads', 'test-scene')).toBeUndefined();
  });
});
