import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storage } from './persist';

interface SleepState {
  minutes: number;
  /** Fade-out length at the end, in minutes. */
  fadeMinutes: number;
  stopAtEnd: boolean;
  dim: boolean;
  endsAt: number | null;
  startedAt: number | null;
  configure: (p: Partial<Pick<SleepState, 'minutes' | 'fadeMinutes' | 'stopAtEnd' | 'dim'>>) => void;
  start: () => void;
  cancel: () => void;
}

export const useSleep = create<SleepState>()(
  persist(
    (set, get) => ({
      minutes: 30,
      fadeMinutes: 5,
      stopAtEnd: true,
      dim: true,
      endsAt: null,
      startedAt: null,
      configure: (p) => set(p),
      start: () => set({ startedAt: Date.now(), endsAt: Date.now() + get().minutes * 60_000 }),
      cancel: () => set({ endsAt: null, startedAt: null }),
    }),
    { name: 'we-sleep', storage, version: 1, partialize: (s) => ({ minutes: s.minutes, fadeMinutes: s.fadeMinutes, stopAtEnd: s.stopAtEnd, dim: s.dim }) },
  ),
);

/** How dim the screen should be (1 = normal) given progress through the timer. */
export function sleepDimFactor(now: number, startedAt: number, endsAt: number): number {
  const total = endsAt - startedAt;
  if (total <= 0) return 0.25;
  const p = Math.min(1, Math.max(0, (now - startedAt) / total));
  return 1 - 0.75 * p;
}
