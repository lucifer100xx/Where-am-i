import { hex, mix, rgba, scale, type RGB } from '@/lib/color';
import { hash01, mulberry32 } from '@/lib/rng';
import { makeSurface, phase, radialGlow, releaseSurface, scrollOffset } from '../canvas';
import { depthColor } from '../palettes';
import type { AnyCanvas, Canvas2D, FrameState, Layer, PrepareEnv } from '../types';

export interface CityOptions {
  /** Street level as fraction of height. */
  base: number;
  /** Building height range as fractions of height. */
  heights: [number, number];
  depth: number;
  seed: number;
  style: 'tokyo' | 'dhaka' | 'generic';
  /** Share of windows lit at night. */
  lit?: number;
  neon?: number;
  /** Width range of buildings in px. */
  widths?: [number, number];
}

interface Sign {
  x: number;
  y: number;
  w: number;
  h: number;
  color: RGB;
  rate: number;
  off: number;
  vertical: boolean;
}

interface Beacon {
  x: number;
  y: number;
  off: number;
}

const NEON: RGB[] = [hex('#ff4f7b'), hex('#46d7ff'), hex('#ffb347'), hex('#b688ff'), hex('#6dffb2')];
const SODIUM: RGB[] = [hex('#ffb35c'), hex('#ffd38a'), hex('#9fe0ff'), hex('#ff6b5a')];

/** A skyline with lit windows, neon signs and blinking aircraft beacons. */
export class CityLayer implements Layer {
  private tile: AnyCanvas | null = null;
  private signs: Sign[] = [];
  private beacons: Beacon[] = [];
  private w = 0;
  private h = 0;
  constructor(private o: CityOptions) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    const { w, h, palette: p, scale: s } = env;
    const o = this.o;
    this.w = w;
    this.h = h;
    const { canvas, ctx } = makeSurface(w, h, s);
    const rand = mulberry32(o.seed);
    const baseY = o.base * h;
    const body = depthColor(p, o.depth, scale(p.land, 1.15));
    const [wmin, wmax] = o.widths ?? [40, 120];
    const litShare = (o.lit ?? 0.35) * p.lamps + 0.05 * p.light;
    const winWarm = o.style === 'tokyo' ? [hex('#ffe2a8'), hex('#cfe8ff'), hex('#fff4d6')] : [hex('#ffc777'), hex('#ffe4b0'), hex('#d9f0ff')];
    this.signs = [];
    this.beacons = [];
    let x = -rand() * 30;
    while (x < w) {
      const bw = wmin + rand() * (wmax - wmin);
      const bh = h * (o.heights[0] + rand() * (o.heights[1] - o.heights[0]));
      const top = baseY - bh;
      ctx.fillStyle = rgba(mix(body, p.haze, rand() * 0.15));
      ctx.fillRect(x, top, bw, bh + 2);
      // Roof details
      if (rand() < 0.35) ctx.fillRect(x + bw * 0.2, top - bh * 0.04, bw * 0.25, bh * 0.04);
      if (o.style === 'dhaka' && rand() < 0.5) {
        // Water tanks and rooftop clutter.
        ctx.fillRect(x + bw * 0.6, top - 8, 10, 8);
      }
      // Windows
      const cols = Math.max(2, Math.floor(bw / 9));
      const rows = Math.max(3, Math.floor(bh / 12));
      const cw = bw / cols;
      const rh = bh / rows;
      for (let r = 1; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const on = rand() < litShare;
          const wx = x + c * cw + cw * 0.25;
          const wy = top + r * rh + rh * 0.2;
          if (on) {
            const wc = winWarm[Math.floor(rand() * winWarm.length)]!;
            ctx.fillStyle = rgba(mix(wc, p.haze, o.depth * 0.5), 0.35 + rand() * 0.55);
          } else {
            ctx.fillStyle = rgba(scale(body, 0.75), 0.6);
          }
          ctx.fillRect(wx, wy, cw * 0.5, rh * 0.5);
        }
      }
      if (o.neon && rand() < o.neon) {
        const vertical = rand() < 0.6;
        const sw = vertical ? Math.max(6, bw * 0.14) : bw * (0.4 + rand() * 0.4);
        const sh = vertical ? bh * (0.2 + rand() * 0.25) : Math.max(6, rh * 1.2);
        this.signs.push({
          x: x + (vertical ? (rand() < 0.5 ? -sw * 0.3 : bw - sw * 0.7) : bw * 0.1),
          y: top + bh * (0.1 + rand() * 0.4),
          w: sw,
          h: sh,
          color: (o.style === 'tokyo' ? NEON : SODIUM)[Math.floor(rand() * (o.style === 'tokyo' ? NEON.length : SODIUM.length))]!,
          rate: 0.02 + rand() * 0.08,
          off: rand(),
          vertical,
        });
      }
      if (bh > h * (o.heights[1] * 0.8) && rand() < 0.7) this.beacons.push({ x: x + bw / 2, y: top - 2, off: rand() });
      x += bw + (o.style === 'dhaka' ? rand() * 2 : 1 + rand() * 6);
    }
    this.tile = canvas;
  }

  draw(ctx: Canvas2D, f: FrameState) {
    if (!this.tile) return;
    ctx.drawImage(this.tile, 0, 0, this.w, this.h);
    const lamps = f.palette.lamps;
    if (lamps < 0.05) return;
    for (const s of this.signs) {
      // Mostly steady with an occasional stutter; periodic in the loop.
      const ph = phase(f, s.rate);
      const stutter = ((ph + s.off) % 1) < 0.04 ? 0.35 : 1;
      const a = lamps * stutter;
      ctx.globalCompositeOperation = 'lighter';
      radialGlow(ctx, s.x + s.w / 2, s.y + s.h / 2, Math.max(s.w, s.h) * 1.4, s.color, 0.28 * a);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = rgba(mix(s.color, hex('#ffffff'), 0.35), 0.9 * a);
      ctx.fillRect(s.x, s.y, s.w, s.h);
      // Glyph-like blocks, deliberately abstract.
      ctx.fillStyle = rgba(scale(s.color, 0.45), 0.8 * a);
      const n = s.vertical ? Math.floor(s.h / (s.w * 1.1)) : Math.floor(s.w / (s.h * 1.1));
      for (let i = 0; i < n; i++) {
        const k = hash01(i, Math.floor(s.off * 1000));
        if (s.vertical) ctx.fillRect(s.x + s.w * 0.25, s.y + i * s.w * 1.1 + s.w * 0.25, s.w * 0.5, s.w * (0.3 + k * 0.4));
        else ctx.fillRect(s.x + i * s.h * 1.1 + s.h * 0.25, s.y + s.h * 0.25, s.h * (0.3 + k * 0.4), s.h * 0.5);
      }
    }
    for (const b of this.beacons) {
      const on = (phase(f, 0.5) + b.off) % 1 < 0.12;
      if (on) radialGlow(ctx, b.x, b.y, 6, hex('#ff4040'), 0.9 * lamps);
    }
  }

  dispose() {
    releaseSurface(this.tile);
    this.tile = null;
  }
}

export interface BokehOptions {
  /** Centre line of the traffic, fraction of height. */
  y: number;
  spread: number;
  count: number;
  colors: RGB[];
  size: [number, number];
  /** px/s; lanes alternate direction when twoWay. */
  speed: number;
  twoWay?: boolean;
  seed: number;
  /** Draw wet-road reflections below each light. */
  reflect?: boolean;
  /** Static, blurry lights (cafe window bokeh). */
  still?: boolean;
}

interface Light {
  x: number;
  y: number;
  r: number;
  c: number;
  dir: number;
  off: number;
}

/** Moving traffic lights and out-of-focus street bokeh. */
export class BokehLayer implements Layer {
  private sprites: AnyCanvas[] = [];
  private lights: Light[] = [];
  private w = 0;
  private h = 0;
  constructor(private o: BokehOptions) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    const { w, h } = env;
    this.w = w;
    this.h = h;
    const rand = mulberry32(this.o.seed);
    this.sprites = this.o.colors.map((c) => {
      const size = 64;
      const { canvas, ctx } = makeSurface(size, size, 1);
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, rgba(mix(c, hex('#ffffff'), 0.4), 1));
      g.addColorStop(0.35, rgba(c, 0.7));
      g.addColorStop(0.75, rgba(c, 0.18));
      g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      return canvas;
    });
    const count = Math.round(this.o.count * (0.4 + env.detail * 0.6));
    this.lights = [];
    for (let i = 0; i < count; i++) {
      const lane = this.o.twoWay ? (rand() < 0.5 ? -1 : 1) : 1;
      this.lights.push({
        x: rand(),
        y: this.o.y + (rand() - 0.5) * this.o.spread + (lane < 0 ? this.o.spread * 0.25 : 0),
        r: this.o.size[0] + rand() * (this.o.size[1] - this.o.size[0]),
        c: Math.floor(rand() * this.o.colors.length),
        dir: lane,
        off: rand(),
      });
    }
  }

  draw(ctx: Canvas2D, f: FrameState) {
    const lamps = Math.max(0.25, f.palette.lamps);
    const span = this.w + 200;
    const off = this.o.still ? 0 : scrollOffset(f, span, this.o.speed);
    ctx.globalCompositeOperation = 'lighter';
    for (const l of this.lights) {
      const sprite = this.sprites[l.c];
      if (!sprite) continue;
      let x = (l.x * span + off * l.dir) % span;
      if (x < 0) x += span;
      x -= 100;
      const y = l.y * this.h;
      const pulse = this.o.still ? 0.75 + 0.25 * Math.sin((phase(f, 0.05) + l.off) * Math.PI * 2) : 1;
      ctx.globalAlpha = 0.75 * lamps * pulse;
      ctx.drawImage(sprite, x - l.r, y - l.r, l.r * 2, l.r * 2);
      if (this.o.reflect) {
        ctx.globalAlpha = 0.25 * lamps;
        ctx.drawImage(sprite, x - l.r * 0.6, y + l.r, l.r * 1.2, l.r * 6);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  dispose() {
    this.sprites.forEach(releaseSurface);
    this.sprites = [];
  }
}
