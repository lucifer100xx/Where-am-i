import { hex, mix, rgba, scale } from '@/lib/color';
import { mulberry32 } from '@/lib/rng';
import { makeSurface, phase, releaseSurface, scrollOffset } from '../canvas';
import type { AnyCanvas, Canvas2D, FrameState, Layer, PrepareEnv } from '../types';

export interface WaterOptions {
  top: number;
  bottom: number;
  kind: 'ocean' | 'river' | 'lake' | 'pond';
  seed: number;
  /** Horizontal drift of ripples in px/s (river current or boat motion). */
  flow?: number;
  /** Number of breaking wave lines (ocean shores). */
  waves?: number;
  /** Seconds per wave cycle. */
  wavePeriod?: number;
  /** Where waves wash up and vanish, fraction of height. */
  shoreline?: number;
}

interface Ripple {
  x: number;
  y: number;
  len: number;
  off: number;
  rate: number;
}

export class WaterLayer implements Layer {
  private base: AnyCanvas | null = null;
  private ripples: Ripple[] = [];
  private y0 = 0;
  private y1 = 0;
  private w = 0;
  constructor(private o: WaterOptions) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    const { w, h, palette: p, scale: s } = env;
    const o = this.o;
    this.w = w;
    this.y0 = o.top * h;
    this.y1 = o.bottom * h;
    const hh = this.y1 - this.y0;
    const { canvas, ctx } = makeSurface(w, hh, s);
    const g = ctx.createLinearGradient(0, 0, 0, hh);
    g.addColorStop(0, rgba(mix(p.skyBottom, p.water, 0.35)));
    g.addColorStop(0.35, rgba(mix(p.skyMid, p.water, 0.6)));
    g.addColorStop(1, rgba(mix(p.water, p.land, 0.35)));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, hh);

    // A soft haze line where water meets the horizon.
    const hz = ctx.createLinearGradient(0, 0, 0, Math.min(14, hh));
    hz.addColorStop(0, rgba(p.haze, 0.6));
    hz.addColorStop(1, rgba(p.haze, 0));
    ctx.fillStyle = hz;
    ctx.fillRect(0, 0, w, Math.min(14, hh));

    // Sun or moon glitter path, baked.
    const b = p.body;
    if (b) {
      const bx = b.x * w;
      const rand = mulberry32(o.seed + 11);
      for (let i = 0; i < 900 * env.detail; i++) {
        const t = Math.pow(rand(), 0.8);
        const y = t * hh;
        const spread = 6 + t * w * 0.09;
        const x = bx + (rand() - 0.5) * 2 * spread * rand();
        const a = (1 - t * 0.7) * b.glow * 0.7;
        ctx.fillStyle = rgba(mix(b.color, hex('#ffffff'), 0.2), a * (0.3 + rand() * 0.7));
        ctx.fillRect(x, y, 2 + t * 14 * rand(), 0.6 + t * 1.6);
      }
    }
    this.base = canvas;

    // Animated ripple glints, denser towards the horizon.
    const rand = mulberry32(o.seed);
    const n = Math.round((w * hh) / 900 * (0.35 + env.detail * 0.65));
    this.ripples = [];
    for (let i = 0; i < n; i++) {
      const t = Math.pow(rand(), 1.6);
      this.ripples.push({ x: rand(), y: t, len: 4 + t * 40 * (0.5 + rand()), off: rand(), rate: 0.15 + rand() * 0.35 });
    }
  }

  draw(ctx: Canvas2D, f: FrameState) {
    if (!this.base) return;
    const p = f.palette;
    const hh = this.y1 - this.y0;
    ctx.drawImage(this.base, 0, this.y0, this.w, hh);

    const light = mix(p.skyBottom, hex('#ffffff'), 0.35);
    const dark = scale(p.water, 0.55);
    const flowOff = scrollOffset(f, this.w, this.o.flow ?? 6);
    ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      for (let i = pass; i < this.ripples.length; i += 2) {
        const r = this.ripples[i]!;
        const ph = phase(f, r.rate);
        const vis = Math.sin((ph + r.off) * Math.PI * 2);
        if (vis < 0.2) continue;
        const persp = 0.3 + r.y * 0.7;
        let x = (r.x * this.w - flowOff * persp) % this.w;
        if (x < 0) x += this.w;
        const y = this.y0 + r.y * hh + Math.sin((ph + r.off) * Math.PI * 4) * 1.5 * persp;
        const len = r.len * vis;
        ctx.moveTo(x - len / 2, y);
        ctx.lineTo(x + len / 2, y);
      }
      ctx.strokeStyle = pass === 0 ? rgba(light, 0.25 + p.light * 0.2) : rgba(dark, 0.35);
      ctx.lineWidth = pass === 0 ? 1 : 1.4;
      ctx.stroke();
    }

    // Breaking waves rolling towards the viewer.
    const waves = this.o.waves ?? 0;
    if (waves > 0) {
      const period = this.o.wavePeriod ?? 9;
      const shore = (this.o.shoreline ?? 0.95) * f.h;
      const base = phase(f, 1 / period);
      const foam = mix(hex('#f4f2ea'), p.skyBottom, 0.3);
      for (let k = 0; k < waves; k++) {
        const ph = (base + k / waves) % 1;
        const t = Math.pow(ph, 1.8);
        const y = this.y0 + t * (shore - this.y0);
        const thickness = 1 + t * 10;
        const fade = Math.min(1, ph * 6) * (ph > 0.85 ? (1 - ph) / 0.15 : 1);
        ctx.beginPath();
        const segs = 48;
        for (let i = 0; i <= segs; i++) {
          const x = (i / segs) * f.w;
          const wob = Math.sin(i * 0.9 + k * 3 + ph * 6) * (1 + t * 5) + Math.sin(i * 0.31 + k) * t * 8;
          if (i === 0) ctx.moveTo(x, y + wob);
          else ctx.lineTo(x, y + wob);
        }
        ctx.strokeStyle = rgba(foam, (0.2 + t * 0.55) * fade * (0.35 + p.light * 0.65));
        ctx.lineWidth = thickness;
        ctx.stroke();
        if (t > 0.55) {
          // Wash: a translucent sheet spreading up the sand.
          ctx.fillStyle = rgba(foam, 0.12 * fade * (0.3 + p.light));
          ctx.fillRect(0, y, f.w, Math.min(shore - y + 20, 40 * t));
        }
      }
    }
  }

  dispose() {
    releaseSurface(this.base);
    this.base = null;
  }
}
