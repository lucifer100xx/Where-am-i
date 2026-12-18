import { describe, expect, it } from 'vitest';
import { formatBytes, formatClock, formatDuration, relativeTime } from './format';
import { isTypingTarget } from './platform';
import { hashString, mulberry32 } from './rng';
import { periodicNoise1D } from './noise';
import { sleepDimFactor } from '@/store/sleep';
import { detectProfile } from '@/engine/visual/profiles';
import { BASE_PALETTES, overcast, palette } from '@/engine/visual/palettes';

describe('format', () => {
  it('formats bytes, clocks and durations', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 ** 2)).toBe('5.0 MB');
    expect(formatClock(25 * 60_000)).toBe('25:00');
    expect(formatClock(3_909_000)).toBe('1:05:09');
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(20)).toBe('<1 min');
    expect(formatDuration(90 * 60)).toBe('1 h 30 min');
    expect(relativeTime(0, 30_000)).toBe('just now');
    expect(relativeTime(0, 86_400_000 * 1.5)).toBe('yesterday');
  });
});

describe('isTypingTarget', () => {
  it('blocks shortcuts in text fields only', () => {
    const el = (tag: string, type?: string) => {
      const e = document.createElement(tag);
      if (type) (e as HTMLInputElement).type = type;
      return e;
    };
    expect(isTypingTarget(el('input', 'text'))).toBe(true);
    expect(isTypingTarget(el('input', 'search'))).toBe(true);
    expect(isTypingTarget(el('textarea'))).toBe(true);
    expect(isTypingTarget(el('input', 'range'))).toBe(false);
    expect(isTypingTarget(el('button'))).toBe(false);
    expect(isTypingTarget(document.body)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('rng and noise', () => {
  it('is deterministic', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(hashString('forest')).toBe(hashString('forest'));
    expect(hashString('forest')).not.toBe(hashString('forests'));
  });

  it('periodic noise wraps exactly at its period', () => {
    const n = periodicNoise1D(7, 100);
    for (const x of [0, 13.5, 42, 99.9]) expect(n(x + 100)).toBeCloseTo(n(x), 6);
  });
});

describe('sleep dimming', () => {
  it('dims from full to a quarter over the timer', () => {
    expect(sleepDimFactor(0, 0, 1000)).toBe(1);
    expect(sleepDimFactor(500, 0, 1000)).toBeCloseTo(0.625);
    expect(sleepDimFactor(5000, 0, 1000)).toBe(0.25);
  });
});

describe('performance profiles', () => {
  it('picks a profile from device hints', () => {
    expect(detectProfile({ saveData: true, cores: 16, memoryGb: 16 })).toBe('eco');
    expect(detectProfile({ cores: 2, memoryGb: 8 })).toBe('eco');
    expect(detectProfile({ cores: 4, memoryGb: 8 })).toBe('balanced');
    expect(detectProfile({ cores: 12, memoryGb: 16 })).toBe('cinematic');
    expect(detectProfile({ mobile: true, cores: 8, memoryGb: 4 })).toBe('eco');
  });
});

describe('palettes', () => {
  it('overcast hides the sun', () => {
    const day = BASE_PALETTES.day;
    expect(day.body?.kind).toBe('sun');
    expect(palette('day', { day: overcast(day) }).body).toBeUndefined();
  });
});
