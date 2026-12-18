import type { TrackId } from '@/data/types';
import { TRACK_IDS } from '@/data/types';
import type { BakeRequest, BakeResponse } from './dsp.worker';
import { bakeTrack, thunderStrike } from './dsp/generators';
import type { Stereo } from './dsp/core';
import { TRACK_TRIM } from './tracks';

export type EngineState = 'unsupported' | 'locked' | 'running' | 'paused';

export interface EngineSnapshot {
  state: EngineState;
  loading: string[];
  error: string | null;
}

interface Track {
  id: string;
  gain: GainNode;
  source: AudioBufferSourceNode | null;
  buffer: AudioBuffer | null;
  loading: Promise<AudioBuffer> | null;
  level: number;
  releaseTimer: number;
}

const BAKE_RATE = 32000;
const RELEASE_AFTER_MS = 45_000;

type CtxCtor = typeof AudioContext;
function audioContextCtor(): CtxCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: CtxCtor; webkitAudioContext?: CtxCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

const isBuiltIn = (id: string): id is TrackId => (TRACK_IDS as readonly string[]).includes(id);

/**
 * Multi-track ambient mixer on the Web Audio API.
 *
 *  track gains ─┬─────────────► sleep gain ─► master gain ─► limiter ─► out
 *  music ───────┴─► reverb ───┘
 *
 * Stems are baked lazily in a worker the first time a track is turned up,
 * looped, and released after being silent for a while. Nothing plays until
 * unlock() runs inside a user gesture, as browsers require.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sleep: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private tracks = new Map<string, Track>();
  private customSources = new Map<string, Blob>();
  private worker: Worker | null = null;
  private reqId = 0;
  private pending = new Map<number, { resolve: (s: Stereo) => void; reject: (e: Error) => void }>();
  private strikeBuffer: AudioBuffer | null = null;
  private desired: Record<string, number> = {};
  private masterLevel = 0.8;
  private muted = false;
  private playing = false;
  private suspendTimer = 0;
  private listeners = new Set<(s: EngineSnapshot) => void>();
  private snap: EngineSnapshot;

  constructor() {
    this.snap = { state: audioContextCtor() ? 'locked' : 'unsupported', loading: [], error: null };
  }

  get snapshot(): EngineSnapshot {
    return this.snap;
  }

  subscribe(fn: (s: EngineSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(patch: Partial<EngineSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l(this.snap));
  }

  get supported() {
    return this.snap.state !== 'unsupported';
  }

  /** Create or resume the audio context. Call from a click, tap or key press. */
  async unlock(): Promise<boolean> {
    const Ctor = audioContextCtor();
    if (!Ctor) return false;
    try {
      if (!this.ctx) {
        this.ctx = new Ctor({ latencyHint: 'playback' });
        this.build(this.ctx);
      }
      if (this.ctx.state !== 'running') await this.ctx.resume();
      const ok = this.ctx.state === 'running';
      if (ok && this.playing) await this.setPlaying(true);
      else if (ok) this.emit({ state: 'paused' });
      return ok;
    } catch (err) {
      this.emit({ error: err instanceof Error ? err.message : 'Audio could not start.' });
      return false;
    }
  }

  private build(ctx: AudioContext) {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.25;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(limiter);
    this.sleep = ctx.createGain();
    this.sleep.connect(this.master);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(ctx, 3.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.reverb.connect(wet).connect(this.sleep);
    ctx.onstatechange = () => {
      if (ctx.state === 'interrupted' as AudioContextState) this.emit({ state: 'paused' });
    };
  }

  private impulse(ctx: AudioContext, seconds: number): AudioBuffer {
    const n = Math.round(seconds * ctx.sampleRate);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6);
    }
    return buf;
  }

  private ensureWorker(): Worker | null {
    if (this.worker || typeof Worker === 'undefined') return this.worker;
    try {
      this.worker = new Worker(new URL('./dsp.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<BakeResponse>) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        if (e.data.error || !e.data.left || !e.data.right) p.reject(new Error(e.data.error ?? 'Sound synthesis failed'));
        else p.resolve({ left: e.data.left, right: e.data.right, sampleRate: e.data.sampleRate ?? BAKE_RATE });
      };
      this.worker.onerror = () => {
        // Fall back to synthesizing on the main thread.
        this.pending.forEach((p) => p.reject(new Error('worker-failed')));
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };
    } catch {
      this.worker = null;
    }
    return this.worker;
  }

  private async bake(track: BakeRequest['track']): Promise<Stereo> {
    const w = this.ensureWorker();
    const local = () => (track === 'thunder-strike' ? thunderStrike(BAKE_RATE, 9) : bakeTrack(track, BAKE_RATE, 1));
    if (!w) return local();
    const id = ++this.reqId;
    try {
      return await new Promise<Stereo>((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        w.postMessage({ id, track, sampleRate: BAKE_RATE, seed: track === 'thunder-strike' ? 9 : 1 } satisfies BakeRequest);
      });
    } catch {
      return local();
    }
  }

  private toBuffer(s: Stereo): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(2, s.left.length, s.sampleRate);
    buf.copyToChannel(s.left as Float32Array<ArrayBuffer>, 0);
    buf.copyToChannel(s.right as Float32Array<ArrayBuffer>, 1);
    return buf;
  }

  private track(id: string): Track | null {
    if (!this.ctx || !this.sleep) return null;
    let t = this.tracks.get(id);
    if (!t) {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.sleep);
      if (id === 'music' && this.reverb) gain.connect(this.reverb);
      t = { id, gain, source: null, buffer: null, loading: null, level: 0, releaseTimer: 0 };
      this.tracks.set(id, t);
    }
    return t;
  }

  private loadBuffer(t: Track): Promise<AudioBuffer> {
    if (t.buffer) return Promise.resolve(t.buffer);
    if (t.loading) return t.loading;
    this.emit({ loading: [...new Set([...this.snap.loading, t.id])] });
    const run = async () => {
      if (isBuiltIn(t.id)) return this.toBuffer(await this.bake(t.id));
      const blob = this.customSources.get(t.id);
      if (!blob) throw new Error('This sound file is no longer available.');
      return await this.ctx!.decodeAudioData(await blob.arrayBuffer());
    };
    t.loading = run()
      .then((b) => {
        t.buffer = b;
        return b;
      })
      .catch((err: unknown) => {
        this.emit({ error: `Couldn't load ${t.id}: ${err instanceof Error ? err.message : String(err)}` });
        throw err;
      })
      .finally(() => {
        t.loading = null;
        this.emit({ loading: this.snap.loading.filter((x) => x !== t.id) });
      });
    return t.loading;
  }

  private async startSource(t: Track) {
    if (t.source || !this.ctx) return;
    const buf = await this.loadBuffer(t).catch(() => null);
    if (!buf || t.source || !this.ctx || t.level <= 0 || !this.playing) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(t.gain);
    // Start at a random point so layered loops don't line up.
    src.start(0, Math.random() * buf.duration);
    t.source = src;
    this.ramp(t.gain.gain, this.target(t), 1.5);
  }

  private stopSource(t: Track) {
    try {
      t.source?.stop();
    } catch {
      /* already stopped */
    }
    t.source?.disconnect();
    t.source = null;
  }

  private target(t: Track): number {
    const trim = isBuiltIn(t.id) ? TRACK_TRIM[t.id] : 0.8;
    return t.level * t.level * trim; // squared: sliders feel linear to the ear
  }

  private ramp(param: AudioParam, value: number, seconds: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.setTargetAtTime(value, now, Math.max(0.01, seconds / 3));
  }

  /** Set one track's level (0..1) with a smooth fade. */
  setLevel(id: string, level: number, fadeSec = 1.2) {
    const v = Math.max(0, Math.min(1, level));
    const t = this.track(id);
    if (!t) return;
    t.level = v;
    window.clearTimeout(t.releaseTimer);
    if (v > 0) {
      if (t.source) this.ramp(t.gain.gain, this.target(t), fadeSec);
      else if (this.playing) void this.startSource(t);
    } else {
      this.ramp(t.gain.gain, 0, fadeSec);
      t.releaseTimer = window.setTimeout(() => {
        if (t.level === 0) {
          this.stopSource(t);
          t.buffer = null; // free memory; rebaked on demand
        }
      }, RELEASE_AFTER_MS);
    }
  }

  /** Crossfade to a full mix. Tracks not listed fade to zero. */
  applyMix(levels: Record<string, number>, fadeSec = 2) {
    this.desired = { ...levels };
    if (!this.ctx) return;
    const ids = new Set([...this.tracks.keys(), ...Object.keys(levels)]);
    ids.forEach((id) => this.setLevel(id, levels[id] ?? 0, fadeSec));
  }

  setMaster(v: number) {
    this.masterLevel = Math.max(0, Math.min(1, v));
    this.applyMaster(0.25);
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.applyMaster(0.25);
  }

  private applyMaster(sec: number) {
    if (!this.master) return;
    const v = this.playing && !this.muted ? this.masterLevel * this.masterLevel : 0;
    this.ramp(this.master.gain, v, sec);
  }

  /** Start or pause all sound. Pausing suspends the context to save power. */
  async setPlaying(p: boolean) {
    this.playing = p;
    window.clearTimeout(this.suspendTimer);
    if (!this.ctx) return;
    if (p) {
      if (this.ctx.state !== 'running') {
        try {
          await this.ctx.resume();
        } catch {
          /* needs a gesture */
        }
      }
      if (this.ctx.state !== 'running') {
        this.emit({ state: 'locked' });
        return;
      }
      this.emit({ state: 'running' });
      this.applyMix(this.desired, 0.01);
      this.applyMaster(0.8);
    } else {
      this.applyMaster(0.3);
      this.emit({ state: 'paused' });
      this.suspendTimer = window.setTimeout(() => {
        if (!this.playing && this.ctx?.state === 'running') void this.ctx.suspend();
      }, 600);
    }
  }

  /** Fade everything out over `seconds` (sleep timer). */
  sleepFade(seconds: number) {
    if (!this.ctx || !this.sleep) return;
    const now = this.ctx.currentTime;
    const g = this.sleep.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0.0001, now + Math.max(1, seconds));
  }

  cancelSleepFade() {
    if (!this.sleep) return;
    this.ramp(this.sleep.gain, 1, 1.5);
  }

  /** Thunder that answers a lightning flash, after the light-vs-sound delay. */
  async strikeThunder(delaySec: number, power: number) {
    if (!this.ctx || !this.sleep || !this.playing) return;
    if (!this.strikeBuffer) this.strikeBuffer = this.toBuffer(await this.bake('thunder-strike'));
    const src = this.ctx.createBufferSource();
    src.buffer = this.strikeBuffer;
    const g = this.ctx.createGain();
    const thunderLevel = this.tracks.get('thunder')?.level ?? 0;
    g.gain.value = (0.35 + 0.45 * thunderLevel) * power;
    src.connect(g).connect(this.sleep);
    src.start(this.ctx.currentTime + delaySec);
    src.onended = () => g.disconnect();
  }

  /** A soft two-tone bell for timer transitions. Plays even if ambience is paused. */
  chime() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 0.25 * Math.max(0.3, this.masterLevel);
    out.connect(ctx.destination);
    [880, 1318.5].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, now + i * 0.18);
      g.gain.linearRampToValueAtTime(0.6, now + i * 0.18 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 2.2);
      o.connect(g).connect(out);
      o.start(now + i * 0.18);
      o.stop(now + i * 0.18 + 2.3);
    });
    window.setTimeout(() => out.disconnect(), 3000);
  }

  /** Register a user-imported audio file as a mixable track. Never leaves the device. */
  registerCustom(id: string, blob: Blob) {
    this.customSources.set(id, blob);
  }

  unregisterCustom(id: string) {
    this.customSources.delete(id);
    const t = this.tracks.get(id);
    if (t) {
      this.stopSource(t);
      t.gain.disconnect();
      this.tracks.delete(id);
    }
  }

  clearError() {
    this.emit({ error: null });
  }

  dispose() {
    this.tracks.forEach((t) => this.stopSource(t));
    this.tracks.clear();
    this.worker?.terminate();
    void this.ctx?.close();
    this.ctx = null;
  }
}

/** The app-wide engine. Sound keeps playing while you browse other pages. */
export const audioEngine = new AudioEngine();
