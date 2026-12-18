import { rgba, type RGB } from '@/lib/color';
import type { AnyCanvas, Canvas2D, FrameState } from './types';

/** Create an offscreen drawing surface sized in CSS px at a given pixel scale. */
export function makeSurface(w: number, h: number, scale: number): { canvas: AnyCanvas; ctx: Canvas2D } {
  const pw = Math.max(1, Math.ceil(w * scale));
  const ph = Math.max(1, Math.ceil(h * scale));
  let canvas: AnyCanvas;
  if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(pw, ph);
  } else {
    const c = document.createElement('canvas');
    c.width = pw;
    c.height = ph;
    canvas = c;
  }
  const ctx = canvas.getContext('2d') as Canvas2D | null;
  if (!ctx) throw new Error('2D canvas is not available on this device.');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { canvas, ctx };
}

export function releaseSurface(canvas: AnyCanvas | null | undefined) {
  if (!canvas) return;
  canvas.width = 1;
  canvas.height = 1;
}

/**
 * Number of whole cycles something should complete over the loop window,
 * given a desired rate in cycles per second. Keeps every animation periodic
 * so rendered video loops are seamless.
 */
export function cycles(f: FrameState, perSecond: number, min = 1): number {
  return Math.max(min, Math.round(perSecond * f.loopSec));
}

/** Phase in [0, 1) of an animation running at roughly `perSecond` cycles/s. */
export function phase(f: FrameState, perSecond: number, min = 1): number {
  const n = cycles(f, perSecond * f.motion, min);
  const p = (f.t / f.loopSec) * n;
  return p - Math.floor(p);
}

/**
 * Horizontal scroll offset for a tile of width `tileW` moving at `pxPerSec`,
 * snapped so it wraps exactly once per whole loop.
 */
export function scrollOffset(f: FrameState, tileW: number, pxPerSec: number): number {
  if (pxPerSec === 0) return 0;
  const speed = pxPerSec * f.speed * f.motion;
  const tiles = Math.round((speed * f.loopSec) / tileW);
  if (tiles === 0) return 0;
  const p = (f.t / f.loopSec) * tiles;
  return (p - Math.floor(p)) * tileW;
}

/** Draw a horizontally tiling surface scrolled left by `offset`. */
export function drawTiled(ctx: Canvas2D, tile: AnyCanvas, tileW: number, tileH: number, y: number, offset: number, viewW: number) {
  let x = -offset;
  while (x < viewW) {
    ctx.drawImage(tile, x, y, tileW, tileH);
    x += tileW;
  }
}

export function radialGlow(ctx: Canvas2D, x: number, y: number, r: number, color: RGB, alpha: number, core = 0) {
  if (alpha <= 0.002 || r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, 1));
  if (core > 0) g.addColorStop(core, rgba(color, 0.6));
  g.addColorStop(1, rgba(color, 0));
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}
