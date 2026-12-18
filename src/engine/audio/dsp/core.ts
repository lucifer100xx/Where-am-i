/**
 * Tiny DSP toolkit for baking loopable ambient stems. Pure functions over
 * Float32Arrays: no Web Audio, so it runs in a worker and in unit tests.
 */

export interface Stereo {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

export type Rand = () => number;

/** RBJ cookbook biquad. Coefficients can be retuned on the fly. */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(
    private sr: number,
    type: 'lowpass' | 'highpass' | 'bandpass',
    freq: number,
    q = 0.707,
  ) {
    this.set(type, freq, q);
  }

  set(type: 'lowpass' | 'highpass' | 'bandpass', freq: number, q = 0.707) {
    const f = Math.min(Math.max(freq, 10), this.sr * 0.45);
    const w0 = (2 * Math.PI * f) / this.sr;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    let b0: number, b1: number, b2: number;
    if (type === 'lowpass') {
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
    } else if (type === 'highpass') {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
    } else {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    }
    const a0 = 1 + alpha;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  process(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

export function pinkSource(rand: Rand) {
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0;
  return () => {
    const w = rand() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
    return out * 0.11;
  };
}

export function brownSource(rand: Rand) {
  let last = 0;
  return () => {
    const w = rand() * 2 - 1;
    last = (last + 0.02 * w) / 1.02;
    return last * 3.5;
  };
}

/** Smooth periodic modulation in [-1, 1] completing whole cycles over `n` samples. */
export function smoothMod(rand: Rand, n: number, maxCycles = 6) {
  const parts = Array.from({ length: 4 }, () => ({
    k: 1 + Math.floor(rand() * maxCycles),
    ph: rand() * Math.PI * 2,
    a: 0.3 + rand() * 0.7,
  }));
  const norm = parts.reduce((s, p) => s + p.a, 0);
  return (i: number) => {
    let v = 0;
    for (const p of parts) v += p.a * Math.sin((2 * Math.PI * p.k * i) / n + p.ph);
    return v / norm;
  };
}

/**
 * Allocate a buffer `seconds` long plus `xfade` seconds of tail, let `fill`
 * write every sample, then fold the tail over the head with an equal-power
 * crossfade so the result loops without a click.
 */
export function bakeLoop(sr: number, seconds: number, xfade: number, fill: (l: Float32Array, r: Float32Array, n: number) => void): Stereo {
  const n = Math.round(seconds * sr);
  const x = Math.round(xfade * sr);
  const l = new Float32Array(n + x);
  const r = new Float32Array(n + x);
  fill(l, r, n);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  left.set(l.subarray(0, n));
  right.set(r.subarray(0, n));
  for (let i = 0; i < x; i++) {
    const t = i / x;
    const fin = Math.sin((t * Math.PI) / 2);
    const fout = Math.cos((t * Math.PI) / 2);
    left[i] = (l[i] ?? 0) * fin + (l[n + i] ?? 0) * fout;
    right[i] = (r[i] ?? 0) * fin + (r[n + i] ?? 0) * fout;
  }
  return { left, right, sampleRate: sr };
}

/** Scale so the loudest sample sits at `peak`. */
export function normalize(s: Stereo, peak = 0.9): Stereo {
  let m = 0;
  for (let i = 0; i < s.left.length; i++) {
    m = Math.max(m, Math.abs(s.left[i]!), Math.abs(s.right[i]!));
  }
  if (m > 0) {
    const k = peak / m;
    for (let i = 0; i < s.left.length; i++) {
      s.left[i]! *= k;
      s.right[i]! *= k;
    }
  }
  return s;
}

/** Add a short decaying noise burst through a bandpass, panned. */
export function addBurst(
  l: Float32Array,
  r: Float32Array,
  sr: number,
  rand: Rand,
  start: number,
  o: { amp: number; decay: number; freq: number; q?: number; pan?: number; len?: number },
) {
  const bp = new Biquad(sr, 'bandpass', o.freq, o.q ?? 1.2);
  const len = Math.round((o.len ?? o.decay * 6) * sr);
  const pan = o.pan ?? 0;
  const gl = Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = Math.sin(((pan + 1) * Math.PI) / 4);
  const k = 1 / (o.decay * sr);
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx >= l.length) break;
    const v = bp.process(rand() * 2 - 1) * o.amp * Math.exp(-i * k);
    l[idx]! += v * gl;
    r[idx]! += v * gr;
  }
}

const SINE_SIZE = 4096;
const SINE = new Float32Array(SINE_SIZE + 1);
for (let i = 0; i <= SINE_SIZE; i++) SINE[i] = Math.sin((i / SINE_SIZE) * Math.PI * 2);

/** Table sine for phase in cycles (0..1 wraps). Faster than Math.sin in bulk synthesis. */
export function fastSin(cyclesPhase: number): number {
  const p = cyclesPhase - Math.floor(cyclesPhase);
  const x = p * SINE_SIZE;
  const i = x | 0;
  const f = x - i;
  return SINE[i]! + (SINE[i + 1]! - SINE[i]!) * f;
}

export function panGains(pan: number): [number, number] {
  return [Math.cos(((pan + 1) * Math.PI) / 4), Math.sin(((pan + 1) * Math.PI) / 4)];
}
