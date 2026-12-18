import type { RGB } from '@/lib/color';
import type { TimeOfDay } from '@/data/types';

export type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface Palette {
  time: TimeOfDay;
  skyTop: RGB;
  skyMid: RGB;
  skyBottom: RGB;
  /** Atmospheric haze colour used to fade distant layers. */
  haze: RGB;
  /** Darkest land/silhouette colour at this time of day. */
  land: RGB;
  water: RGB;
  /** Overall daylight, 0 (night) to 1 (noon). */
  light: number;
  /** Strength of artificial lights (windows, lamps), 0..1. */
  lamps: number;
  stars: number;
  body?: { kind: 'sun' | 'moon'; x: number; y: number; r: number; color: RGB; glow: number };
}

/** Everything a layer may read when drawing a frame. Sizes are CSS pixels. */
export interface FrameState {
  t: number;
  dt: number;
  w: number;
  h: number;
  palette: Palette;
  /** Particle / detail density, 0.2 (eco) .. 1 (cinematic). */
  detail: number;
  /** 0..1. Reduced motion lowers this; it slows ambient animation. */
  motion: number;
  /** Journey / scroll speed multiplier. */
  speed: number;
  /** All periodic motion completes whole cycles over this many seconds. */
  loopSec: number;
  /** Interior light flicker 0..1, shared so the fire glow and frame glow agree. */
  flicker: number;
  /** Current rain intensity, so frames can react (roof drips). */
  rain: number;
}

export interface PrepareEnv {
  w: number;
  h: number;
  /** Device pixels per CSS pixel for offscreen tiles. */
  scale: number;
  palette: Palette;
  detail: number;
}

export interface Layer {
  /** Pre-render static art for the current size and palette. */
  prepare(env: PrepareEnv): void;
  draw(ctx: Canvas2D, f: FrameState): void;
  dispose?(): void;
}
