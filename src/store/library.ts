import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AppMode, MixLevels, TimeOfDay, WeatherState } from '@/data/types';
import { storage, uid } from './persist';

export interface SessionEntry {
  id: string;
  sceneId: string;
  mode: AppMode;
  startedAt: number;
  seconds: number;
}

export interface SoundPreset {
  id: string;
  name: string;
  levels: MixLevels & Record<string, number>;
  createdAt: number;
}

export interface ScenePreset {
  id: string;
  name: string;
  sceneId: string;
  levels: Record<string, number>;
  master: number;
  weather: WeatherState;
  time: TimeOfDay;
  brightness: number;
  warmth: number;
  createdAt: number;
}

interface LibraryState {
  favorites: string[];
  recents: { sceneId: string; at: number }[];
  history: SessionEntry[];
  soundPresets: SoundPreset[];
  scenePresets: ScenePreset[];
  toggleFavorite: (id: string) => void;
  isFavorite: (id: string) => boolean;
  markPlayed: (id: string) => void;
  logSession: (e: Omit<SessionEntry, 'id'>) => void;
  addSoundPreset: (name: string, levels: Record<string, number>) => SoundPreset;
  removeSoundPreset: (id: string) => void;
  addScenePreset: (p: Omit<ScenePreset, 'id' | 'createdAt'>) => ScenePreset;
  removeScenePreset: (id: string) => void;
  clearHistory: () => void;
  forgetScene: (id: string) => void;
  importData: (d: Partial<Pick<LibraryState, 'favorites' | 'soundPresets' | 'scenePresets'>>) => void;
}

const MAX_RECENTS = 12;
const MAX_HISTORY = 300;

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      favorites: [],
      recents: [],
      history: [],
      soundPresets: [],
      scenePresets: [],
      toggleFavorite: (id) =>
        set((s) => ({ favorites: s.favorites.includes(id) ? s.favorites.filter((f) => f !== id) : [id, ...s.favorites] })),
      isFavorite: (id) => get().favorites.includes(id),
      markPlayed: (id) =>
        set((s) => ({ recents: [{ sceneId: id, at: Date.now() }, ...s.recents.filter((r) => r.sceneId !== id)].slice(0, MAX_RECENTS) })),
      logSession: (e) => {
        if (e.seconds < 20) return; // ignore drive-by scene switches
        set((s) => ({ history: [{ ...e, id: uid() }, ...s.history].slice(0, MAX_HISTORY) }));
      },
      addSoundPreset: (name, levels) => {
        const p: SoundPreset = { id: uid(), name: name.trim() || 'Untitled mix', levels: { ...levels }, createdAt: Date.now() };
        set((s) => ({ soundPresets: [p, ...s.soundPresets] }));
        return p;
      },
      removeSoundPreset: (id) => set((s) => ({ soundPresets: s.soundPresets.filter((p) => p.id !== id) })),
      addScenePreset: (p) => {
        const full: ScenePreset = { ...p, name: p.name.trim() || 'Untitled preset', id: uid(), createdAt: Date.now() };
        set((s) => ({ scenePresets: [full, ...s.scenePresets] }));
        return full;
      },
      removeScenePreset: (id) => set((s) => ({ scenePresets: s.scenePresets.filter((p) => p.id !== id) })),
      clearHistory: () => set({ history: [], recents: [] }),
      forgetScene: (id) =>
        set((s) => ({
          favorites: s.favorites.filter((f) => f !== id),
          recents: s.recents.filter((r) => r.sceneId !== id),
          scenePresets: s.scenePresets.filter((p) => p.sceneId !== id),
        })),
      importData: (d) =>
        set((s) => ({
          favorites: [...new Set([...(d.favorites ?? []), ...s.favorites])],
          soundPresets: [...(d.soundPresets ?? []).filter((p) => !s.soundPresets.some((x) => x.id === p.id)), ...s.soundPresets],
          scenePresets: [...(d.scenePresets ?? []).filter((p) => !s.scenePresets.some((x) => x.id === p.id)), ...s.scenePresets],
        })),
    }),
    { name: 'we-library', storage, version: 1 },
  ),
);
