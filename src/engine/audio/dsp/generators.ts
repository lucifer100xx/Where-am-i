import { mulberry32 } from '@/lib/rng';
import type { TrackId } from '@/data/types';
import { addBurst, bakeLoop, Biquad, brownSource, fastSin, normalize, panGains, pinkSource, smoothMod, type Rand, type Stereo } from './core';

/**
 * Every ambient stem is synthesized here from noise, filters and simple
 * oscillators. Nothing is sampled or downloaded, so there are no licensing
 * questions and every sound works offline. Each generator returns a loop that
 * repeats without a click.
 */

type Gen = (sr: number, rand: Rand) => Stereo;

const white: Gen = (sr, rand) =>
  bakeLoop(sr, 8, 0.5, (l, r) => {
    for (let i = 0; i < l.length; i++) {
      l[i] = (rand() * 2 - 1) * 0.3;
      r[i] = (rand() * 2 - 1) * 0.3;
    }
  });

const brown: Gen = (sr, rand) =>
  normalize(
    bakeLoop(sr, 10, 1, (l, r) => {
      const a = brownSource(rand);
      const b = brownSource(rand);
      for (let i = 0; i < l.length; i++) {
        l[i] = a();
        r[i] = b();
      }
    }),
    0.7,
  );

const rain: Gen = (sr, rand) =>
  normalize(
    bakeLoop(sr, 12, 1, (l, r, n) => {
      const pl = pinkSource(rand);
      const pr = pinkSource(rand);
      const hl = new Biquad(sr, 'highpass', 450);
      const hr = new Biquad(sr, 'highpass', 450);
      const ll = new Biquad(sr, 'lowpass', 7500);
      const lr = new Biquad(sr, 'lowpass', 7500);
      const body = brownSource(rand);
      const bodyLp = new Biquad(sr, 'lowpass', 280);
      const mod = smoothMod(rand, n, 3);
      for (let i = 0; i < l.length; i++) {
        const m = 1 + 0.15 * mod(i % n);
        const b = bodyLp.process(body()) * 0.35;
        l[i] = ll.process(hl.process(pl())) * 0.9 * m + b;
        r[i] = lr.process(hr.process(pr())) * 0.9 * m + b;
      }
      // Individual drops on leaves and glass.
      const drops = Math.round((l.length / sr) * 28);
      for (let k = 0; k < drops; k++) {
        addBurst(l, r, sr, rand, Math.floor(rand() * l.length), {
          amp: 0.05 + rand() * 0.25,
          decay: 0.002 + rand() * 0.008,
          freq: 1800 + rand() * 4500,
          q: 2 + rand() * 4,
          pan: rand() * 2 - 1,
        });
      }
    }),
    0.8,
  );

const wind: Gen = (sr, rand) =>
  normalize(
    bakeLoop(sr, 20, 2, (l, r, n) => {
      const sl = brownSource(rand);
      const sr2 = brownSource(rand);
      const bl = new Biquad(sr, 'bandpass', 400, 0.8);
      const br = new Biquad(sr, 'bandpass', 400, 0.8);
      const fm = smoothMod(rand, n, 4);
      const gm = smoothMod(rand, n, 5);
      for (let i = 0; i < l.length; i++) {
        const j = i % n;
        if (i % 64 === 0) {
          const f = 260 + 380 * (0.5 + 0.5 * fm(j));
          bl.set('bandpass', f, 0.9);
          br.set('bandpass', f * 1.07, 0.9);
        }
        const g = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * gm(j), 2);
        l[i] = bl.process(sl()) * g * 3;
        r[i] = br.process(sr2()) * g * 3;
      }
    }),
    0.75,
  );

const fireplace: Gen = (sr, rand) =>
  normalize(
    bakeLoop(sr, 12, 1, (l, r, n) => {
      const roar = brownSource(rand);
      const lp = new Biquad(sr, 'lowpass', 520);
      const hiss = new Biquad(sr, 'highpass', 3200);
      const mod = smoothMod(rand, n, 6);
      for (let i = 0; i < l.length; i++) {
        const m = 0.7 + 0.3 * mod(i % n);
        const v = lp.process(roar()) * 0.5 * m;
        const h = hiss.process(rand() * 2 - 1) * 0.015;
        l[i] = v + h;
        r[i] = v * 0.92 + h;
      }
      const crackles = Math.round((l.length / sr) * 9);
      for (let k = 0; k < crackles; k++) {
        const start = Math.floor(rand() * l.length);
        const cluster = 1 + Math.floor(rand() * 4);
        for (let c = 0; c < cluster; c++) {
          addBurst(l, r, sr, rand, start + Math.floor(rand() * sr * 0.05), {
            amp: 0.15 + rand() * 0.5,
            decay: 0.0006 + rand() * 0.002,
            freq: 1500 + rand() * 4000,
            q: 0.8,
            pan: rand() * 1.2 - 0.6,
          });
        }
      }
      const pops = Math.round((l.length / sr) * 0.6);
      for (let k = 0; k < pops; k++) {
        const start = Math.floor(rand() * l.length);
        addBurst(l, r, sr, rand, start, { amp: 0.9, decay: 0.004, freq: 900 + rand() * 900, q: 0.7, pan: rand() - 0.5 });
      }
    }),
    0.8,
  );

const ocean: Gen = (sr, rand) =>
  normalize(
    bakeLoop(sr, 27, 1.5, (l, r) => {
      const period = 9;
      const src = [pinkSource(rand), pinkSource(rand)];
      const filt = [new Biquad(sr, 'lowpass', 800), new Biquad(sr, 'lowpass', 800)];
      const rumble = brownSource(rand);
      const rlp = new Biquad(sr, 'lowpass', 180);
      const amps = [1, 0.8, 0.92];
      for (let i = 0; i < l.length; i++) {
        const t = i / sr;
        const rb = rlp.process(rumble()) * 0.25;
        for (let ch = 0; ch < 2; ch++) {
          const tt = t + ch * 0.07;
          const wave = Math.floor(tt / period);
          const u = (tt % period) / period;
          const env = u < 0.55 ? Math.pow(u / 0.55, 2.2) * 0.75 : 0.75 * Math.exp(-(u - 0.55) * 4.5) + 0.12 * Math.sin(Math.min(1, (u - 0.55) * 2.2) * Math.PI);
          const a = amps[wave % 3]!;
          if (i % 32 === 0) filt[ch]!.set('lowpass', 350 + 4200 * env * a, 0.6);
          const v = filt[ch]!.process(src[ch]!()) * (0.1 + env * a * 1.1) + rb;
          (ch === 0 ? l : r)[i] = v;
        }
      }
    }),
    0.85,
  );

const train: Gen = (sr, rand) =>
  normalize(
    bakeLoop(sr, 16, 0.25, (l, r, n) => {
      const rumble = brownSource(rand);
      const rlp = new Biquad(sr, 'lowpass', 170);
      const hissBp = new Biquad(sr, 'bandpass', 900, 0.7);
      const sway = smoothMod(rand, n, 8);
      for (let i = 0; i < l.length; i++) {
        const s = 1 + 0.12 * sway(i % n);
        const v = rlp.process(rumble()) * 0.9 * s;
        const h = hissBp.process(rand() * 2 - 1) * 0.06;
        l[i] = v + h;
        r[i] = v + h * 0.9;
      }
      // Rail joints: da-dum ... da-dum, repeating every two seconds.
      const pattern = [0, 0.13, 0.95, 1.08];
      const period = 2;
      for (let c = 0; c * period < l.length / sr; c++) {
        for (const off of pattern) {
          const start = Math.round((c * period + off + 0.05) * sr);
          if (start >= l.length) continue;
          const len = Math.round(0.09 * sr);
          for (let i = 0; i < len && start + i < l.length; i++) {
            const t = i / sr;
            const env = Math.exp(-t * 45);
            const thump = Math.sin(2 * Math.PI * 68 * t) * env * 0.55;
            l[start + i]! += thump;
            r[start + i]! += thump * 0.95;
          }
          addBurst(l, r, sr, rand, start, { amp: 0.35, decay: 0.012, freq: 1300, q: 0.9, pan: 0 });
        }
      }
    }),
    0.85,
  );

/** One bird phrase into the buffers. */
function birdPhrase(l: Float32Array, r: Float32Array, sr: number, rand: Rand, start: number, gain: number) {
  const kind = Math.floor(rand() * 3);
  const [gl, gr] = panGains(rand() * 1.6 - 0.8);
  const write = (i: number, v: number) => {
    if (i < 0 || i >= l.length) return;
    l[i]! += v * gl * gain;
    r[i]! += v * gr * gain;
  };
  if (kind === 0) {
    // Chirp series sweeping downwards.
    const count = 3 + Math.floor(rand() * 4);
    const f0 = 3800 + rand() * 2000;
    let t0 = 0;
    for (let c = 0; c < count; c++) {
      const len = 0.05 + rand() * 0.05;
      const ns = Math.round(len * sr);
      let ph = 0;
      for (let i = 0; i < ns; i++) {
        const u = i / ns;
        const f = f0 * (1 - 0.35 * u);
        ph += f / sr;
        write(start + Math.round(t0 * sr) + i, fastSin(ph) * Math.sin(Math.PI * u) * 0.5);
      }
      t0 += len + 0.06 + rand() * 0.05;
    }
  } else if (kind === 1) {
    // Two-note whistle with vibrato.
    const notes = [2300 + rand() * 600, 2900 + rand() * 700];
    let t0 = 0;
    for (const f of notes) {
      const ns = Math.round(0.28 * sr);
      let ph = 0;
      for (let i = 0; i < ns; i++) {
        const u = i / ns;
        ph += (f * (1 + 0.012 * Math.sin(2 * Math.PI * 7 * (i / sr)))) / sr;
        write(start + Math.round(t0 * sr) + i, fastSin(ph) * Math.pow(Math.sin(Math.PI * u), 0.6) * 0.45);
      }
      t0 += 0.34;
    }
  } else {
    // Fast trill.
    const f = 3600 + rand() * 1500;
    const ns = Math.round((0.5 + rand() * 0.5) * sr);
    let ph = 0;
    for (let i = 0; i < ns; i++) {
      const u = i / ns;
      ph += f / sr;
      const am = 0.5 + 0.5 * Math.sin(2 * Math.PI * 24 * (i / sr));
      write(start + i, fastSin(ph) * am * Math.sin(Math.PI * u) * 0.35);
    }
  }
}

const birds: Gen = (sr, rand) =>
  bakeLoop(sr, 24, 1, (l, r, n) => {
    const leaves = pinkSource(rand);
    const hp = new Biquad(sr, 'highpass', 2200);
    for (let i = 0; i < l.length; i++) {
      const v = hp.process(leaves()) * 0.05;
      l[i] = v;
      r[i] = v;
    }
    const phrases = 11;
    for (let k = 0; k < phrases; k++) {
      const start = Math.floor(((k + rand() * 0.7) / phrases) * (n - sr * 1.5));
      birdPhrase(l, r, sr, rand, start, 0.5 + rand() * 0.5);
    }
  });

const crickets: Gen = (sr, rand) =>
  bakeLoop(sr, 12, 0.3, (l, r) => {
    const amb = brownSource(rand);
    const lp = new Biquad(sr, 'lowpass', 300);
    for (let i = 0; i < l.length; i++) {
      const v = lp.process(amb()) * 0.08;
      l[i] = v;
      r[i] = v;
    }
    const voices = [
      { f: 4300, period: 0.6, pulses: 3, pan: -0.6, amp: 0.16, off: 0.05 },
      { f: 4700, period: 0.75, pulses: 4, pan: 0.5, amp: 0.12, off: 0.31 },
      { f: 3900, period: 1.0, pulses: 3, pan: 0.05, amp: 0.08, off: 0.52 },
    ];
    for (const v of voices) {
      const [gl, gr] = panGains(v.pan);
      for (let t = v.off; t < l.length / sr; t += v.period) {
        for (let p = 0; p < v.pulses; p++) {
          const start = Math.round((t + p * 0.045) * sr);
          const ns = Math.round(0.028 * sr);
          for (let i = 0; i < ns && start + i < l.length; i++) {
            const u = i / ns;
            const s = Math.sin((2 * Math.PI * v.f * i) / sr) * Math.sin(Math.PI * u) * v.amp;
            l[start + i]! += s * gl;
            r[start + i]! += s * gr;
          }
        }
      }
    }
  });

const forest: Gen = (sr, rand) =>
  normalize(
    bakeLoop(sr, 20, 1.5, (l, r, n) => {
      const pl = pinkSource(rand);
      const pr = pinkSource(rand);
      const bl = new Biquad(sr, 'bandpass', 2400, 0.5);
      const br = new Biquad(sr, 'bandpass', 2600, 0.5);
      const low = brownSource(rand);
      const llp = new Biquad(sr, 'lowpass', 260);
      const mod = smoothMod(rand, n, 4);
      for (let i = 0; i < l.length; i++) {
        const g = 0.2 + 0.18 * (0.5 + 0.5 * mod(i % n));
        const lo = llp.process(low()) * 0.3;
        l[i] = bl.process(pl()) * g * 2 + lo;
        r[i] = br.process(pr()) * g * 2 + lo;
      }
      for (let k = 0; k < 4; k++) {
        const start = Math.floor(((k + rand() * 0.6) / 4) * (n - sr * 1.5));
        birdPhrase(l, r, sr, rand, start, 0.12);
      }
    }),
    0.7,
  );

const city: Gen = (sr, rand) =>
  normalize(
    bakeLoop(sr, 24, 1.5, (l, r, n) => {
      const rum = brownSource(rand);
      const lp = new Biquad(sr, 'lowpass', 240);
      const mur = pinkSource(rand);
      const mbp = new Biquad(sr, 'bandpass', 520, 1);
      for (let i = 0; i < l.length; i++) {
        const v = lp.process(rum()) * 0.6 + mbp.process(mur()) * 0.25 + Math.sin((2 * Math.PI * 60 * i) / sr) * 0.006;
        l[i] = v;
        r[i] = v * 0.97;
      }
      // Passing cars: filtered swells that move across the stereo field.
      for (let k = 0; k < 5; k++) {
        const start = Math.floor(((k + rand() * 0.5) / 5) * (n - sr * 4));
        const dur = Math.round((3 + rand() * 2) * sr);
        const src = pinkSource(rand);
        const bp = new Biquad(sr, 'bandpass', 500, 0.8);
        const dir = rand() < 0.5 ? -1 : 1;
        for (let i = 0; i < dur && start + i < l.length; i++) {
          const u = i / dur;
          if (i % 64 === 0) bp.set('bandpass', 380 + 600 * Math.sin(Math.PI * u), 0.8);
          const env = Math.pow(Math.sin(Math.PI * u), 2) * 0.9;
          const [gl, gr] = panGains(dir * (u * 2 - 1));
          const v = bp.process(src()) * env;
          l[start + i]! += v * gl;
          r[start + i]! += v * gr;
        }
      }
      // Distant horns.
      for (let k = 0; k < 2; k++) {
        const start = Math.floor(rand() * (n - sr));
        const f = 380 + rand() * 140;
        const dur = Math.round((0.18 + rand() * 0.2) * sr);
        const [gl, gr] = panGains(rand() * 1.4 - 0.7);
        const hlp = new Biquad(sr, 'lowpass', 1400);
        for (let i = 0; i < dur; i++) {
          const t = i / sr;
          const u = i / dur;
          const sq = Math.sign(Math.sin(2 * Math.PI * f * t)) * 0.5 + Math.sign(Math.sin(2 * Math.PI * f * 1.25 * t)) * 0.5;
          const v = hlp.process(sq) * Math.sin(Math.PI * Math.min(1, u * 3)) * 0.05;
          l[start + i]! += v * gl;
          r[start + i]! += v * gr;
        }
      }
    }),
    0.75,
  );

const fan: Gen = (sr, rand) =>
  normalize(
    bakeLoop(sr, 6, 0.5, (l, r) => {
      const pl = pinkSource(rand);
      const pr = pinkSource(rand);
      const ll = new Biquad(sr, 'lowpass', 1600);
      const lr = new Biquad(sr, 'lowpass', 1600);
      for (let i = 0; i < l.length; i++) {
        const t = i / sr;
        const blade = 1 + 0.07 * Math.sin(2 * Math.PI * 18 * t);
        const hum = Math.sin(2 * Math.PI * 120 * t) * 0.025 + Math.sin(2 * Math.PI * 240 * t) * 0.01;
        l[i] = ll.process(pl()) * 1.2 * blade + hum;
        r[i] = lr.process(pr()) * 1.2 * blade + hum;
      }
    }),
    0.7,
  );

function rumbleInto(l: Float32Array, r: Float32Array, sr: number, rand: Rand, start: number, length: number, gain: number) {
  const src = brownSource(rand);
  const lp = new Biquad(sr, 'lowpass', 200);
  const roll = Array.from({ length: 5 }, () => ({ f: 0.4 + rand() * 2.5, ph: rand() * 6.28 }));
  const len = Math.round(length * sr);
  const crack = Math.round(0.12 * sr);
  const hp = new Biquad(sr, 'highpass', 900);
  for (let i = 0; i < len && start + i < l.length; i++) {
    const t = i / sr;
    if (i % 64 === 0) lp.set('lowpass', 120 + 220 * Math.exp(-t * 0.6), 0.7);
    const attack = Math.min(1, t / 0.25);
    const decay = Math.exp(-t / (length * 0.32));
    let mod = 0;
    for (const p of roll) mod += Math.sin(2 * Math.PI * p.f * t + p.ph);
    const env = attack * decay * (0.6 + 0.4 * (mod / 5));
    let v = lp.process(src()) * env * 2.2 * gain;
    if (i < crack) v += hp.process(rand() * 2 - 1) * Math.exp(-i / (0.025 * sr)) * 0.5 * gain;
    l[start + i]! += v;
    r[start + i]! += v * (0.85 + 0.15 * Math.sin(t));
  }
}

const thunder: Gen = (sr, rand) =>
  normalize(
    bakeLoop(sr, 30, 1, (l, r) => {
      rumbleInto(l, r, sr, rand, Math.round(2.5 * sr), 9, 1);
      rumbleInto(l, r, sr, rand, Math.round(16 * sr), 11, 0.7);
    }),
    0.85,
  );

/** A single, non-looping thunderclap for lightning strikes. */
export function thunderStrike(sr: number, seed: number): Stereo {
  const rand = mulberry32(seed);
  const n = Math.round(10 * sr);
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  rumbleInto(l, r, sr, rand, 0, 9, 1);
  return normalize({ left: l, right: r, sampleRate: sr }, 0.9);
}

/** Slow ambient pad with occasional plucked notes, in A minor. */
const music: Gen = (sr, rand) => {
  const chordLen = 12;
  const chords = [
    [220.0, 261.63, 329.63, 392.0, 493.88], // Am9
    [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj7(9)
    [130.81, 196.0, 246.94, 329.63, 392.0], // Cmaj7
    [196.0, 246.94, 293.66, 329.63, 440.0], // G6(9)
  ];
  const total = chordLen * chords.length;
  return normalize(
    bakeLoop(sr, total, 3, (l, r, n) => {
      const fade = 4;
      for (let c = 0; c <= chords.length; c++) {
        const chord = chords[c % chords.length]!;
        const t0 = c * chordLen - fade / 2;
        const t1 = t0 + chordLen + fade;
        const s0 = Math.max(0, Math.round(t0 * sr));
        const s1 = Math.min(l.length, Math.round(t1 * sr));
        chord.forEach((f, v) => {
          const det = 1 + (v % 2 ? 0.0012 : -0.0012);
          let pl = rand();
          let pr = rand();
          const amp = (v === 0 ? 0.16 : 0.1) * (1 - v * 0.08);
          for (let i = s0; i < s1; i++) {
            const t = i / sr - t0;
            const env = Math.min(1, t / fade, (t1 - t0 - t) / fade);
            const e = Math.max(0, env) * amp;
            pl += f / sr;
            pr += (f * det) / sr;
            l[i]! += (fastSin(pl) + 0.25 * fastSin(pl * 2) + 0.08 * fastSin(pl * 3)) * e;
            r[i]! += (fastSin(pr) + 0.25 * fastSin(pr * 2) + 0.08 * fastSin(pr * 3)) * e;
          }
        });
      }
      // Sparse plucks on the A minor pentatonic.
      const scale = [440, 523.25, 587.33, 659.25, 783.99, 880];
      for (let t = 1.5; t < n / sr - 3; t += 2.2 + rand() * 2.6) {
        const f = scale[Math.floor(rand() * scale.length)]!;
        const start = Math.round(t * sr);
        const dur = Math.round(2.4 * sr);
        const [gl, gr] = panGains(rand() * 1.2 - 0.6);
        let ph = 0;
        for (let i = 0; i < dur && start + i < l.length; i++) {
          const tt = i / sr;
          ph += f / sr;
          const env = Math.min(1, tt * 200) * Math.exp(-tt * 1.8) * 0.12;
          const v = (fastSin(ph) + 0.3 * fastSin(ph * 2)) * env;
          l[start + i]! += v * gl;
          r[start + i]! += v * gr;
        }
      }
    }),
    0.75,
  );
};

export const GENERATORS: Record<TrackId, Gen> = {
  rain,
  thunder,
  wind,
  fireplace,
  ocean,
  train,
  birds,
  crickets,
  forest,
  city,
  fan,
  white,
  brown,
  music,
};

/** Bake a track deterministically. */
export function bakeTrack(id: TrackId, sampleRate: number, seed = 1): Stereo {
  const gen = GENERATORS[id];
  return gen(sampleRate, mulberry32(seed ^ id.length * 7919));
}
