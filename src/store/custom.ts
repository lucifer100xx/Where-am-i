import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SceneDefinition } from '@/data/types';
import { deleteBlob } from '@/lib/idb';
import { storage } from './persist';

interface CustomState {
  scenes: SceneDefinition[];
  save: (s: SceneDefinition) => void;
  remove: (id: string) => Promise<void>;
}

/** Scenes the user built. Their media lives in IndexedDB 'blobs', never uploaded. */
export const useCustomScenes = create<CustomState>()(
  persist(
    (set, get) => ({
      scenes: [],
      save: (s) =>
        set((st) => {
          const i = st.scenes.findIndex((x) => x.id === s.id);
          if (i < 0) return { scenes: [s, ...st.scenes] };
          const next = [...st.scenes];
          next[i] = s;
          return { scenes: next };
        }),
      remove: async (id) => {
        const s = get().scenes.find((x) => x.id === id);
        if (!s) return;
        const blobIds = new Set<string>();
        if (s.visual.kind === 'media') blobIds.add(s.visual.blobId);
        s.audio.custom?.forEach((c) => blobIds.add(c.id));
        if (s.thumbnail.startsWith('blob:id:')) blobIds.add(s.thumbnail.slice('blob:id:'.length));
        await Promise.all([...blobIds].map((b) => deleteBlob(b)));
        set((st) => ({ scenes: st.scenes.filter((x) => x.id !== id) }));
      },
    }),
    { name: 'we-custom-scenes', storage, version: 1 },
  ),
);
