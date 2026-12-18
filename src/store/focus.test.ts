import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_FOCUS, dayKey, nextPhase, phaseMs, remaining, useFocus, type FocusTimer } from './focus';

const t = (p: Partial<FocusTimer>): FocusTimer => ({ phase: 'work', status: 'idle', endsAt: null, remainingMs: 0, round: 0, ...p });

describe('pomodoro cycle', () => {
  it('alternates work and short breaks, then a long break after the set rounds', () => {
    const cfg = { ...DEFAULT_FOCUS, rounds: 3 };
    let timer = t({});
    const seen: string[] = [];
    for (let i = 0; i < 7; i++) {
      const n = nextPhase(cfg, timer);
      seen.push(n.phase);
      timer = t({ phase: n.phase, round: n.round });
    }
    expect(seen).toEqual(['short', 'work', 'short', 'work', 'long', 'work', 'short']);
  });

  it('remaining time follows the wall clock while running', () => {
    expect(remaining(t({ status: 'running', endsAt: 10_000 }), 4_000)).toBe(6_000);
    expect(remaining(t({ status: 'running', endsAt: 10_000 }), 12_000)).toBe(0);
    expect(remaining(t({ status: 'paused', remainingMs: 1234 }), 99_999)).toBe(1234);
  });
});

describe('focus store', () => {
  beforeEach(() => useFocus.setState({ config: DEFAULT_FOCUS, timer: t({ remainingMs: phaseMs(DEFAULT_FOCUS, 'work') }), stats: {}, tasks: [] }));

  it('finishing a work session logs today’s minutes and moves to a break', () => {
    useFocus.getState().start();
    const endsAt = useFocus.getState().timer.endsAt!;
    expect(useFocus.getState().tick(endsAt - 1)).toBeNull();
    expect(useFocus.getState().tick(endsAt + 5)).toBe('work');
    const s = useFocus.getState();
    expect(s.timer.phase).toBe('short');
    expect(s.timer.status).toBe('idle');
    expect(s.stats[dayKey(endsAt)]).toEqual({ minutes: 25, sessions: 1 });
  });

  it('auto-start runs the next phase immediately', () => {
    useFocus.getState().setConfig({ autoStart: true });
    useFocus.getState().start();
    const endsAt = useFocus.getState().timer.endsAt!;
    useFocus.getState().tick(endsAt);
    expect(useFocus.getState().timer.status).toBe('running');
    expect(useFocus.getState().timer.endsAt).toBe(endsAt + phaseMs(DEFAULT_FOCUS, 'short'));
  });

  it('pause keeps the remaining time; tasks ignore blank input', () => {
    useFocus.getState().start();
    useFocus.getState().pause();
    expect(useFocus.getState().timer.status).toBe('paused');
    expect(useFocus.getState().timer.remainingMs).toBeGreaterThan(24 * 60_000);
    useFocus.getState().addTask('   ');
    useFocus.getState().addTask('Write report');
    expect(useFocus.getState().tasks.map((x) => x.text)).toEqual(['Write report']);
  });
});
