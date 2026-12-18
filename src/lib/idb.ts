import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { StateStorage } from 'zustand/middleware';

export interface StoredBlob {
  id: string;
  blob: Blob;
  name: string;
  type: string;
  size: number;
  createdAt: number;
}

export interface DownloadFileRecord {
  url: string;
  bytes: number;
  sha256: string;
  type: string;
  verified: boolean;
  /** Bytes fetched so far, for resuming. */
  received: number;
  chunks: number;
}

export interface DownloadRecord {
  sceneId: string;
  quality: string;
  files: DownloadFileRecord[];
  status: 'partial' | 'complete';
  bytes: number;
  updatedAt: number;
}

interface WindowEscapeDB extends DBSchema {
  kv: { key: string; value: string };
  blobs: { key: string; value: StoredBlob };
  chunks: { key: string; value: ArrayBuffer };
  downloads: { key: string; value: DownloadRecord };
}

let dbp: Promise<IDBPDatabase<WindowEscapeDB>> | null = null;

export function db(): Promise<IDBPDatabase<WindowEscapeDB>> {
  if (!dbp) {
    dbp = openDB<WindowEscapeDB>('windowescape', 1, {
      upgrade(d) {
        d.createObjectStore('kv');
        d.createObjectStore('blobs', { keyPath: 'id' });
        d.createObjectStore('chunks');
        d.createObjectStore('downloads', { keyPath: 'sceneId' });
      },
      blocked() {
        console.warn('WindowEscape: database upgrade blocked by another open tab.');
      },
    });
  }
  return dbp;
}

/** Zustand persistence backed by IndexedDB instead of localStorage. */
export const idbStorage: StateStorage = {
  async getItem(name) {
    return (await (await db()).get('kv', name)) ?? null;
  },
  async setItem(name, value) {
    await (await db()).put('kv', value, name);
  },
  async removeItem(name) {
    await (await db()).delete('kv', name);
  },
};

export async function putBlob(b: StoredBlob) {
  await (await db()).put('blobs', b);
}
export async function getBlob(id: string) {
  return (await db()).get('blobs', id);
}
export async function deleteBlob(id: string) {
  await (await db()).delete('blobs', id);
}
export async function allBlobs() {
  return (await db()).getAll('blobs');
}

/** Wipe everything WindowEscape stores in IndexedDB. */
export async function clearDatabase() {
  const d = await db();
  await Promise.all([d.clear('kv'), d.clear('blobs'), d.clear('chunks'), d.clear('downloads')]);
}

export const isQuotaError = (err: unknown) =>
  err instanceof DOMException && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
