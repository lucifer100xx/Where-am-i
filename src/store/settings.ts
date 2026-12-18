import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PerformancePreference, QualityPreference } from '@/data/types';
import { DEFAULT_SCENE_ID } from '@/data/scenes';
import { storage } from './persist';

export type ThemePref = 'dark' | 'light' | 'system';
export type MotionPref = 'system' | 'reduce' | 'full';

export interface SettingsState {
  theme: ThemePref;
  performance: PerformancePreference;
  quality: QualityPreference;
  motion: MotionPref;
  defaultSceneId: string;
  /** Master volume new sessions start with. */
  defaultMaster: number;
  /** On scene change: load the scene's own mix, or keep the current one. */
  mixOnSwitch: 'scene' | 'keep';
  autoHideSec: number;
  /** Lightning flashes are off until the user explicitly allows them. */
  allowLightning: boolean;
  greetingName: string;
  clock24h: boolean;
  shortcuts: boolean;
  keepAwake: boolean;
  set: (patch: Partial<Omit<SettingsState, 'set' | 'reset'>>) => void;
  reset: () => void;
}

export const DEFAULT_SETTINGS = {
  theme: 'dark' as ThemePref,
  performance: 'auto' as PerformancePreference,
  quality: 'auto' as QualityPreference,
  motion: 'system' as MotionPref,
  defaultSceneId: DEFAULT_SCENE_ID,
  defaultMaster: 0.7,
  mixOnSwitch: 'scene' as const,
  autoHideSec: 3,
  allowLightning: false,
  greetingName: '',
  clock24h: false,
  shortcuts: true,
  keepAwake: true,
};

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(patch),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    { name: 'we-settings', storage, version: 1 },
  ),
);

/** Effective reduced-motion flag: the user's choice, or the OS preference. */
export function prefersReducedMotion(pref: MotionPref): boolean {
  if (pref === 'reduce') return true;
  if (pref === 'full') return false;
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
