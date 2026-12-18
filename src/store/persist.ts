import { createJSONStorage } from 'zustand/middleware';
import { idbStorage } from '@/lib/idb';

export const storage = createJSONStorage(() => idbStorage);

type Persisted = { persist: { hasHydrated: () => boolean; onFinishHydration: (fn: () => void) => () => void } };

/** Resolves once every persisted store has loaded from IndexedDB. */
export function whenHydrated(stores: Persisted[]): Promise<void> {
  return Promise.all(
    stores.map(
      (s) =>
        new Promise<void>((resolve) => {
          if (s.persist.hasHydrated()) return resolve();
          const off = s.persist.onFinishHydration(() => {
            off();
            resolve();
          });
        }),
    ),
  ).then(() => undefined);
}

export const uid = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
