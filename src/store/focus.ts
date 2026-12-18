import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storage, uid } from './persist';

export type FocusPhase = 'work' | 'short' | 'long';
export type TimerStatus = 'idle' | 'running' | 'paused';

export interface FocusConfig {
  work: number;
  short: number;
  long: number;
  /** Work sessions before a long break. */
  rounds: number;
  autoStart: boolean;
  chime: boolean;
}

export interface FocusTimer {
  phase: FocusPhase;
  status: TimerStatus;
  /** Epoch ms the running phase ends at. Wall-clock based so it survives tab throttling. */
  endsAt: number | null;
  remainingMs: number;
  /** Completed work sessions in the current cycle. */
  round: number;
}

export interface Task {
  id: string;
  text: string;
  done: boolean;
}

export interface DayStats {
  minutes: number;
  sessions: number;
}

export const DEFAULT_FOCUS: FocusConfig = { work: 25, short: 5, long: 15, rounds: 4, autoStart: false, chime: true };

export const phaseMs = (cfg: FocusConfig, p: FocusPhase) => (p === 'work' ? cfg.work : p === 'short' ? cfg.short : cfg.long) * 60_000;

/** What comes after a phase finishes. Pure, for testing. */
export function nextPhase(cfg: FocusConfig, t: FocusTimer): { phase: FocusPhase; round: number } {
  if (t.phase === 'work') {
    const round = t.round + 1;
    return round >= cfg.rounds ? { phase: 'long', round } : { phase: 'short', round };
  }
  return { phase: 'work', round: t.phase === 'long' ? 0 : t.round };
}

export function remaining(t: FocusTimer, now: number): number {
  if (t.status === 'running' && t.endsAt) return Math.max(0, t.endsAt - now);
  return t.remainingMs;
}

export const dayKey = (d: Date | number = Date.now()) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

interface FocusState {
  config: FocusConfig;
  timer: FocusTimer;
  tasks: Task[];
  stats: Record<string, DayStats>;
  setConfig: (c: Partial<FocusConfig>) => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
  skip: () => void;
  /** Advance if the running phase has ended. Returns the phase that just finished, if any. */
  tick: (now?: number) => FocusPhase | null;
  addTask: (text: string) => void;
  toggleTask: (id: string) => void;
  removeTask: (id: string) => void;
  clearDone: () => void;
}

const idle = (cfg: FocusConfig): FocusTimer => ({ phase: 'work', status: 'idle', endsAt: null, remainingMs: phaseMs(cfg, 'work'), round: 0 });

export const useFocus = create<FocusState>()(
  persist(
    (set, get) => ({
      config: DEFAULT_FOCUS,
      timer: idle(DEFAULT_FOCUS),
      tasks: [],
      stats: {},
      setConfig: (c) =>
        set((s) => {
          const config = { ...s.config, ...c };
          const timer = s.timer.status === 'idle' ? { ...s.timer, remainingMs: phaseMs(config, s.timer.phase) } : s.timer;
          return { config, timer };
        }),
      start: () =>
        set((s) => {
          if (s.timer.status === 'running') return {};
          return { timer: { ...s.timer, status: 'running', endsAt: Date.now() + s.timer.remainingMs } };
        }),
      pause: () =>
        set((s) => {
          if (s.timer.status !== 'running') return {};
          return { timer: { ...s.timer, status: 'paused', remainingMs: remaining(s.timer, Date.now()), endsAt: null } };
        }),
      reset: () => set((s) => ({ timer: idle(s.config) })),
      skip: () =>
        set((s) => {
          const n = nextPhase(s.config, s.timer);
          return { timer: { phase: n.phase, round: n.round, status: 'idle', endsAt: null, remainingMs: phaseMs(s.config, n.phase) } };
        }),
      tick: (now = Date.now()) => {
        const s = get();
        const t = s.timer;
        if (t.status !== 'running' || !t.endsAt || now < t.endsAt) return null;
        const finished = t.phase;
        const n = nextPhase(s.config, t);
        const stats = { ...s.stats };
        if (finished === 'work') {
          const k = dayKey(t.endsAt);
          const d = stats[k] ?? { minutes: 0, sessions: 0 };
          stats[k] = { minutes: d.minutes + s.config.work, sessions: d.sessions + 1 };
        }
        const ms = phaseMs(s.config, n.phase);
        set({
          stats,
          timer: s.config.autoStart
            ? { phase: n.phase, round: n.round, status: 'running', endsAt: now + ms, remainingMs: ms }
            : { phase: n.phase, round: n.round, status: 'idle', endsAt: null, remainingMs: ms },
        });
        return finished;
      },
      addTask: (text) => {
        const t = text.trim();
        if (!t) return;
        set((s) => ({ tasks: [...s.tasks, { id: uid(), text: t.slice(0, 200), done: false }] }));
      },
      toggleTask: (id) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) })),
      removeTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
      clearDone: () => set((s) => ({ tasks: s.tasks.filter((t) => !t.done) })),
    }),
    { name: 'we-focus', storage, version: 1 },
  ),
);
