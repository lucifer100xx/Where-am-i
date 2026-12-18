import { hex, mix, rgba, scale, type RGB } from '@/lib/color';
import { mulberry32 } from '@/lib/rng';
import { drawTiled, makeSurface, phase, radialGlow, releaseSurface, scrollOffset } from '../canvas';
import type { AnyCanvas, Canvas2D, FrameState, Layer, PrepareEnv } from '../types';

export interface SkyOptions {
  /** Where the sky gradient reaches its lowest colour (fraction of height). */
  horizon: number;
  /** Cloud cover 0..1. */
  clouds?: number;
  /** Vertical band the clouds live in, as fractions of height. */
  cloudBand?: [number, number];
  /** Cloud drift in px/s. */
  drift?: number;
  seed: number;
  /** Draw the sun or moon from the palette. */
  body?: boolean;
  /** Extra star density multiplier (space scenes use more). */
  starDensity?: number;
  /** Optional nebula glow colours (space). */
  nebula?: RGB[];
}

interface Star {
  x: number;
  y: number;
  r: number;
  a: number;
  rate: number;
  off: number;
}

export class SkyLayer implements Layer {
  private base: AnyCanvas | null = null;
  private clouds: AnyCanvas | null = null;
  private cloudW = 0;
  private cloudH = 0;
  private cloudY = 0;
  private twinklers: Star[] = [];
  private env: PrepareEnv | null = null;

  constructor(private o: SkyOptions) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    this.env = env;
    const { w, h, palette: p, scale: s } = env;
    const rand = mulberry32(this.o.seed);
    const { canvas, ctx } = makeSurface(w, h, s);
    const hy = h * this.o.horizon;
    const g = ctx.createLinearGradient(0, 0, 0, hy);
    g.addColorStop(0, rgba(p.skyTop));
    g.addColorStop(0.55, rgba(p.skyMid));
    g.addColorStop(1, rgba(p.skyBottom));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Nebulae: very soft colour clouds.
    for (const c of this.o.nebula ?? []) {
      const x = rand() * w;
      const y = rand() * hy * 0.8;
      radialGlow(ctx, x, y, Math.max(w, h) * (0.25 + rand() * 0.25), c, 0.22);
    }

    // Stars: most are baked; a handful twinkle at draw time.
    const density = (this.o.starDensity ?? 1) * p.stars;
    this.twinklers = [];
    if (density > 0.01) {
      const count = Math.round(((w * hy) / 2600) * density * (0.4 + env.detail * 0.6));
      for (let i = 0; i < count; i++) {
        const x = rand() * w;
        const y = Math.pow(rand(), 1.3) * hy * 0.95;
        const fade = 1 - y / hy;
        const r = rand() < 0.08 ? 1.2 + rand() * 0.6 : 0.4 + rand() * 0.6;
        const a = (0.25 + rand() * 0.75) * fade * Math.min(1, p.stars);
        if (rand() < 0.12) {
          this.twinklers.push({ x, y, r: r + 0.2, a, rate: 0.2 + rand() * 0.6, off: rand() });
        } else {
          ctx.fillStyle = `rgba(240,238,228,${a})`;
          ctx.fillRect(x, y, r, r);
        }
      }
    }

    // Sun / moon.
    const b = p.body;
    if (this.o.body !== false && b) {
      const bx = b.x * w;
      const by = b.y * hy;
      radialGlow(ctx, bx, by, b.r * 9, b.color, b.glow * 0.5);
      radialGlow(ctx, bx, by, b.r * 3, b.color, b.glow * 0.8);
      ctx.fillStyle = rgba(b.color);
      ctx.beginPath();
      ctx.arc(bx, by, b.r, 0, Math.PI * 2);
      ctx.fill();
      if (b.kind === 'moon') {
        ctx.fillStyle = rgba(scale(b.color, 0.82), 0.5);
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(bx + (rand() - 0.5) * b.r, by + (rand() - 0.5) * b.r, b.r * (0.12 + rand() * 0.2), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    this.base = canvas;

    // Clouds: a horizontally tiling strip of soft puffs.
    const cover = this.o.clouds ?? 0;
    if (cover > 0.01) {
      const [b0, b1] = this.o.cloudBand ?? [0.08, 0.5];
      this.cloudY = b0 * h;
      this.cloudH = (b1 - b0) * h;
      this.cloudW = Math.ceil(w * 1.6);
      const surf = makeSurface(this.cloudW, this.cloudH, s);
      const lit = mix(p.skyBottom, hex('#ffffff'), 0.35 * p.light);
      const shade = mix(p.skyTop, p.haze, 0.5);
      const banks = Math.round(6 + cover * 14);
      for (let i = 0; i < banks; i++) {
        const cx = rand() * this.cloudW;
        const cy = this.cloudH * (0.15 + rand() * 0.7);
        const bw = 80 + rand() * 260 * (0.5 + cover);
        const puffs = 5 + Math.floor(rand() * 8);
        const depth = cy / this.cloudH;
        const col = mix(lit, shade, 0.25 + depth * 0.5);
        for (let k = 0; k < puffs; k++) {
          const px = cx + (rand() - 0.5) * bw;
          const py = cy + (rand() - 0.5) * bw * 0.18;
          const r = bw * (0.12 + rand() * 0.18);
          for (const dx of [-this.cloudW, 0, this.cloudW]) {
            radialGlow(surf.ctx, px + dx, py, r, col, 0.25 + cover * 0.35, 0.35);
          }
        }
      }
      this.clouds = surf.canvas;
    }
  }

  draw(ctx: Canvas2D, f: FrameState) {
    if (!this.base || !this.env) return;
    ctx.drawImage(this.base, 0, 0, this.env.w, this.env.h);
    for (const s of this.twinklers) {
      const ph = phase(f, s.rate);
      const a = s.a * (0.55 + 0.45 * Math.sin((ph + s.off) * Math.PI * 2));
      ctx.fillStyle = `rgba(245,242,230,${a})`;
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    if (this.clouds) {
      const off = scrollOffset(f, this.cloudW, this.o.drift ?? 4);
      drawTiled(ctx, this.clouds, this.cloudW, this.cloudH, this.cloudY, off, f.w);
    }
  }

  dispose() {
    releaseSurface(this.base);
    releaseSurface(this.clouds);
    this.base = null;
    this.clouds = null;
  }
}
