import { describe, expect, it } from 'vitest';
import { TRACK_IDS } from '@/data/types';
import { bakeLoop, normalize } from './core';
import { bakeTrack, thunderStrike } from './generators';

const SR = 16000;

function stats(a: Float32Array) {
  let peak = 0;
  let sum = 0;
  let maxStep = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i] ?? 0;
    if (!Number.isFinite(v)) throw new Error(`non-finite sample at ${i}`);
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
    if (i > 0) maxStep = Math.max(maxStep, Math.abs(v - (a[i - 1] ?? 0)));
  }
  return { peak, rms: Math.sqrt(sum / a.length), maxStep };
}

describe('sound generators', () => {
  for (const id of TRACK_IDS) {
    it(`${id}: finite, audible, within range and loops without a click`, () => {
      const s = bakeTrack(id, SR, 7);
      expect(s.left.length).toBe(s.right.length);
      expect(s.left.length).toBeGreaterThan(SR * 4);
      for (const ch of [s.left, s.right]) {
        const st = stats(ch);
        expect(st.peak).toBeLessThanOrEqual(1);
        expect(st.rms).toBeGreaterThan(1e-4);
        // The jump from the last sample back to the first is no bigger than
        // the largest step inside the loop: no audible seam.
        const seam = Math.abs((ch[0] ?? 0) - (ch[ch.length - 1] ?? 0));
        expect(seam).toBeLessThanOrEqual(st.maxStep + 1e-6);
      }
    }, 30000);
  }

  it('is deterministic for a seed and varies between seeds', () => {
    const a = bakeTrack('rain', SR, 3);
    const b = bakeTrack('rain', SR, 3);
    const c = bakeTrack('rain', SR, 4);
    expect(a.left.subarray(1000, 1100)).toEqual(b.left.subarray(1000, 1100));
    expect(a.left.subarray(1000, 1100)).not.toEqual(c.left.subarray(1000, 1100));
  });

  it('thunder strikes are finite one-shots', () => {
    const s = thunderStrike(SR, 2);
    expect(stats(s.left).peak).toBeGreaterThan(0.01);
    expect(stats(s.left).peak).toBeLessThanOrEqual(1);
  });
});

describe('dsp core', () => {
  it('bakeLoop folds the tail so the loop is continuous', () => {
    // A ramp has a big seam unless the tail is crossfaded into the head.
    const s = bakeLoop(1000, 1, 0.1, (l, r) => {
      for (let i = 0; i < l.length; i++) l[i] = r[i] = Math.sin(i * 0.05) * 0.5 + i / l.length;
    });
    expect(s.left.length).toBe(1000);
    const seam = Math.abs((s.left[0] ?? 0) - (s.left[999] ?? 0));
    expect(seam).toBeLessThan(0.05);
  });

  it('normalize scales to the requested peak', () => {
    const s = normalize({ left: Float32Array.from([0.1, -0.2]), right: Float32Array.from([0.05, 0]), sampleRate: 1 }, 0.8);
    expect(Math.max(...s.left.map(Math.abs))).toBeCloseTo(0.8);
  });
});
