import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AppMode, QualityPreference, SceneDefinition, TimeOfDay, WeatherKind, WeatherState } from '@/data/types';
import { WEATHER_KINDS } from '@/data/types';
import { sceneMixDefaults } from '@/data/registry';
import { storage } from './persist';

export const EMPTY_WEATHER: WeatherState = { rain: 0, snow: 0, fog: 0, lightning: 0, condensation: 0, dust: 0 };

export interface JourneyState {
  /** Planned length in minutes. */
  minutes: number;
  /** Accumulated seconds of travel (only advances while playing). */
  elapsed: number;
  active: boolean;
}

export interface PlayerState {
  sceneId: string | null;
  playing: boolean;
  mode: AppMode;
  levels: Record<string, number>;
  master: number;
  muted: boolean;
  weather: WeatherState;
  time: TimeOfDay;
  brightness: number;
  warmth: number;
  /** 'live' forces the procedural renderer even when a video loop exists. */
  quality: QualityPreference | 'live';
  controlsHidden: boolean;
  journey: JourneyState;
  /** Session bookkeeping for history. */
  sessionStart: number | null;
  lastActive: number;

  loadScene: (scene: SceneDefinition, opts?: { keepMix?: boolean; master?: number }) => void;
  setPlaying: (p: boolean) => void;
  setMode: (m: AppMode) => void;
  setLevel: (id: string, v: number) => void;
  setLevels: (levels: Record<string, number>) => void;
  setMaster: (v: number) => void;
  toggleMute: () => void;
  setWeather: (k: WeatherKind, v: number) => void;
  setTime: (t: TimeOfDay) => void;
  setBrightness: (v: number) => void;
  setWarmth: (v: number) => void;
  setQuality: (q: QualityPreference | 'live') => void;
  setControlsHidden: (h: boolean) => void;
  startJourney: (minutes: number) => void;
  tickJourney: (dt: number) => void;
  stopJourney: () => void;
}

/** Weather a scene starts with: its defaults, limited to what it supports. Lightning always starts off. */
export function sceneWeather(scene: SceneDefinition): WeatherState {
  const w = { ...EMPTY_WEATHER };
  for (const k of WEATHER_KINDS) {
    if (scene.weather.supported.includes(k) && k !== 'lightning') w[k] = scene.weather.defaults[k] ?? 0;
  }
  return w;
}

export const usePlayer = create<PlayerState>()(
  persist(
    (set, get) => ({
      sceneId: null,
      playing: false,
      mode: 'escape',
      levels: {},
      master: 0.7,
      muted: false,
      weather: { ...EMPTY_WEATHER },
      time: 'night',
      brightness: 1,
      warmth: 0,
      quality: 'auto',
      controlsHidden: false,
      journey: { minutes: 30, elapsed: 0, active: false },
      sessionStart: null,
      lastActive: Date.now(),

      loadScene: (scene, opts) => {
        const s = get();
        const levels = opts?.keepMix && s.sceneId ? s.levels : sceneMixDefaults(scene);
        set({
          sceneId: scene.id,
          levels,
          weather: sceneWeather(scene),
          time: scene.time.default,
          brightness: scene.custom?.brightness ?? 1,
          warmth: scene.custom?.warmth ?? 0,
          master: opts?.master ?? s.master,
          journey: { ...s.journey, elapsed: 0, active: s.journey.active && !!scene.journey },
          mode: s.mode === 'journey' && !scene.journey ? 'escape' : s.mode,
          lastActive: Date.now(),
        });
      },
      setPlaying: (p) => set({ playing: p, lastActive: Date.now() }),
      setMode: (m) => set({ mode: m }),
      setLevel: (id, v) => set((s) => ({ levels: { ...s.levels, [id]: Math.max(0, Math.min(1, v)) } })),
      setLevels: (levels) => set({ levels: { ...levels } }),
      setMaster: (v) => set({ master: Math.max(0, Math.min(1, v)), muted: false }),
      toggleMute: () => set((s) => ({ muted: !s.muted })),
      setWeather: (k, v) => set((s) => ({ weather: { ...s.weather, [k]: Math.max(0, Math.min(1, v)) } })),
      setTime: (t) => set({ time: t }),
      setBrightness: (v) => set({ brightness: Math.max(0.2, Math.min(1.3, v)) }),
      setWarmth: (v) => set({ warmth: Math.max(-1, Math.min(1, v)) }),
      setQuality: (q) => set({ quality: q }),
      setControlsHidden: (h) => set({ controlsHidden: h }),
      startJourney: (minutes) => set({ journey: { minutes, elapsed: 0, active: true }, mode: 'journey' }),
      tickJourney: (dt) =>
        set((s) => {
          if (!s.journey.active) return {};
          const elapsed = Math.min(s.journey.minutes * 60, s.journey.elapsed + dt);
          return { journey: { ...s.journey, elapsed } };
        }),
      stopJourney: () => set((s) => ({ journey: { ...s.journey, active: false, elapsed: 0 } })),
    }),
    {
      name: 'we-player',
      storage,
      version: 1,
      partialize: (s) => ({
        sceneId: s.sceneId,
        mode: s.mode,
        levels: s.levels,
        master: s.master,
        muted: s.muted,
        weather: s.weather,
        time: s.time,
        brightness: s.brightness,
        warmth: s.warmth,
        quality: s.quality,
        journey: { ...s.journey, active: false },
        lastActive: s.lastActive,
      }),
    },
  ),
);
