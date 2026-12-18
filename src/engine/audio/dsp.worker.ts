/// <reference lib="webworker" />
import type { TrackId } from '@/data/types';
import { bakeTrack, thunderStrike } from './dsp/generators';

export interface BakeRequest {
  id: number;
  track: TrackId | 'thunder-strike';
  sampleRate: number;
  seed: number;
}

export interface BakeResponse {
  id: number;
  left?: Float32Array;
  right?: Float32Array;
  sampleRate?: number;
  error?: string;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (e: MessageEvent<BakeRequest>) => {
  const { id, track, sampleRate, seed } = e.data;
  try {
    const s = track === 'thunder-strike' ? thunderStrike(sampleRate, seed) : bakeTrack(track, sampleRate, seed);
    const res: BakeResponse = { id, left: s.left, right: s.right, sampleRate: s.sampleRate };
    ctx.postMessage(res, [s.left.buffer, s.right.buffer]);
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? err.message : String(err) } satisfies BakeResponse);
  }
};
