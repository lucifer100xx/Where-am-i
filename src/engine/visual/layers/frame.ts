import { hex, mix, rgba, scale, type RGB } from '@/lib/color';
import { mulberry32 } from '@/lib/rng';
import { makeSurface, phase, radialGlow, releaseSurface } from '../canvas';
import type { AnyCanvas, Canvas2D, FrameState, Layer, PrepareEnv } from '../types';

export type FrameStyle =
  | 'train'
  | 'house'
  | 'cabin'
  | 'arched'
  | 'plane'
  | 'station'
  | 'cafe'
  | 'veranda'
  | 'windshield'
  | 'bow'
  | 'apartment';

export interface FrameOptions {
  style: FrameStyle;
  /** Base wall colour before lighting. */
  wall?: RGB;
  /** Warm interior light: source position (fractions) and strength. */
  glow?: { x: number; y: number; color: RGB; strength: number; flicker?: boolean };
  curtains?: boolean;
  /** Iron window grille, common on South Asian city windows. */
  grille?: boolean;
}

export interface GlassRect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  arch?: boolean;
}

const TAU = Math.PI * 2;

function roundRect(ctx: Canvas2D | Path2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function glassPath(g: GlassRect): Path2D {
  const p = new Path2D();
  if (g.arch) {
    const r = g.w / 2;
    p.moveTo(g.x, g.y + g.h);
    p.lineTo(g.x, g.y + r);
    p.arc(g.x + r, g.y + r, r, Math.PI, 0);
    p.lineTo(g.x + g.w, g.y + g.h);
    p.closePath();
  } else {
    roundRect(p, g.x, g.y, g.w, g.h, g.r);
  }
  return p;
}

/**
 * The window you look through. Pre-rendered twice (unlit and lit) so the
 * interior glow can flicker with a single extra draw per frame.
 */
export class FrameLayer implements Layer {
  private unlit: AnyCanvas | null = null;
  private lit: AnyCanvas | null = null;
  private w = 0;
  private h = 0;
  glass: GlassRect | null = null;
  private leds: { x: number; y: number; off: number; c: RGB }[] = [];
  private cup: { x: number; y: number; s: number } | null = null;
  private drips: number[] = [];
  private roofY = 0;
  private floorY = 0;

  constructor(private o: FrameOptions) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    const { w, h } = env;
    this.w = w;
    this.h = h;
    this.glass = this.computeGlass(w, h);
    this.unlit = this.render(env, false);
    this.lit = this.o.glow ? this.render(env, true) : null;
  }

  private computeGlass(w: number, h: number): GlassRect | null {
    const portrait = h > w;
    const m = Math.min(w, h);
    switch (this.o.style) {
      case 'train':
        return portrait
          ? { x: w * 0.06, y: h * 0.12, w: w * 0.88, h: h * 0.56, r: m * 0.06 }
          : { x: w * 0.1, y: h * 0.1, w: w * 0.8, h: h * 0.64, r: m * 0.06 };
      case 'house':
      case 'cabin':
        return portrait
          ? { x: w * 0.1, y: h * 0.1, w: w * 0.8, h: h * 0.62, r: 4 }
          : { x: w * 0.16, y: h * 0.09, w: w * 0.68, h: h * 0.68, r: 4 };
      case 'arched': {
        const gw = portrait ? w * 0.7 : Math.min(w * 0.38, h * 0.62);
        return { x: (w - gw) / 2, y: h * 0.07, w: gw, h: h * 0.74, r: 0, arch: true };
      }
      case 'plane': {
        const gw = portrait ? w * 0.74 : Math.min(w * 0.5, h * 0.64);
        const gh = Math.min(gw * 1.3, h * 0.86);
        return { x: (w - gw) / 2, y: (h - gh) / 2 - h * 0.02, w: gw, h: gh, r: gw * 0.45 };
      }
      case 'station':
        return { x: w * 0.05, y: h * 0.07, w: w * 0.9, h: h * 0.8, r: m * 0.08 };
      case 'cafe':
        return { x: w * 0.03, y: h * 0.04, w: w * 0.94, h: h * 0.7, r: 2 };
      case 'apartment':
        return { x: w * 0.04, y: h * 0.05, w: w * 0.92, h: h * 0.84, r: 2 };
      case 'windshield':
        return { x: w * 0.06, y: h * 0.06, w: w * 0.88, h: h * 0.72, r: m * 0.04 };
      case 'veranda':
      case 'bow':
        return null;
    }
  }

  private wallColor(env: PrepareEnv): RGB {
    const p = env.palette;
    const base = this.o.wall ?? hex('#2b2521');
    const daylight = mix(base, scale(mix(base, p.skyBottom, 0.25), 1.6), p.light * 0.55);
    return daylight;
  }

  private render(env: PrepareEnv, lit: boolean): AnyCanvas {
    const { w, h, scale: s, palette: p } = env;
    const { canvas, ctx } = makeSurface(w, h, s);
    const g = this.glass;
    const wall = this.wallColor(env);
    const style = this.o.style;
    const rand = mulberry32(7);

    const cutGlass = () => {
      if (!g) return;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fill(glassPath(g));
      ctx.globalCompositeOperation = 'source-over';
    };

    if (style === 'veranda') {
      this.drawVeranda(ctx, env);
    } else if (style === 'bow') {
      this.drawBow(ctx, env);
    } else {
      // Wall
      const wg = ctx.createLinearGradient(0, 0, 0, h);
      wg.addColorStop(0, rgba(scale(wall, 0.8)));
      wg.addColorStop(1, rgba(scale(wall, 0.55)));
      ctx.fillStyle = wg;
      ctx.fillRect(0, 0, w, h);

      if (style === 'cabin') {
        // Log wall: horizontal logs with dark seams.
        const logH = Math.max(18, h / 16);
        for (let y = 0; y < h; y += logH) {
          const lg = ctx.createLinearGradient(0, y, 0, y + logH);
          lg.addColorStop(0, rgba(scale(wall, 1.05)));
          lg.addColorStop(0.6, rgba(scale(wall, 0.85)));
          lg.addColorStop(1, rgba(scale(wall, 0.45)));
          ctx.fillStyle = lg;
          ctx.fillRect(0, y, w, logH);
        }
      }
      if (style === 'station') {
        ctx.strokeStyle = rgba(scale(wall, 1.4), 0.35);
        ctx.lineWidth = 1;
        for (let x = 0; x < w; x += w / 8) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(0, h * 0.93);
        ctx.lineTo(w, h * 0.93);
        ctx.stroke();
        this.leds = Array.from({ length: 6 }, (_, i) => ({
          x: w * (0.08 + i * 0.03),
          y: h * 0.955,
          off: rand(),
          c: i % 3 === 0 ? hex('#ff7a59') : hex('#7cf0c5'),
        }));
      }
      if (style === 'arched') this.drawShelves(ctx, env, g!);

      cutGlass();

      if (g) {
        // Inner reveal / bezel.
        ctx.save();
        ctx.lineWidth = style === 'plane' ? Math.max(10, g.w * 0.06) : style === 'apartment' || style === 'cafe' ? 6 : 12;
        const bezel = style === 'plane' ? mix(wall, hex('#ffffff'), 0.2) : scale(wall, 0.6);
        ctx.strokeStyle = rgba(bezel);
        ctx.stroke(glassPath(g));
        ctx.lineWidth = 2;
        ctx.strokeStyle = rgba(scale(wall, 1.5), 0.4);
        ctx.stroke(glassPath({ ...g, x: g.x - 6, y: g.y - 6, w: g.w + 12, h: g.h + 12, r: g.r + 6 }));
        ctx.restore();

        // Mullions.
        ctx.fillStyle = rgba(scale(wall, 0.7));
        const bar = style === 'apartment' ? 5 : 8;
        if (style === 'house' || style === 'cabin') {
          ctx.fillRect(g.x + g.w / 2 - bar / 2, g.y, bar, g.h);
          ctx.fillRect(g.x, g.y + g.h * 0.42, g.w, bar);
        } else if (style === 'arched') {
          ctx.fillRect(g.x + g.w / 2 - 3, g.y, 6, g.h);
          for (const k of [0.45, 0.72]) ctx.fillRect(g.x, g.y + g.h * k, g.w, 6);
        } else if (style === 'station') {
          ctx.fillStyle = rgba(scale(wall, 0.9));
          ctx.fillRect(g.x + g.w / 3 - 7, g.y, 14, g.h);
          ctx.fillRect(g.x + (2 * g.w) / 3 - 7, g.y, 14, g.h);
        } else if (style === 'apartment') {
          ctx.fillRect(g.x + g.w * 0.5 - bar / 2, g.y, bar, g.h);
        } else if (style === 'cafe') {
          ctx.fillRect(g.x + g.w * 0.62, g.y, 5, g.h);
        } else if (style === 'train') {
          ctx.fillRect(g.x, g.y + g.h * 0.2, g.w, 6);
        }

        // Sill / table / counter / dashboard.
        const below = g.y + g.h;
        if (style === 'train') {
          const ty = below + h * 0.06;
          const tg = ctx.createLinearGradient(0, ty, 0, h);
          tg.addColorStop(0, rgba(mix(hex('#5b4636'), wall, 0.3)));
          tg.addColorStop(1, rgba(scale(hex('#2a1f18'), 0.8)));
          ctx.fillStyle = tg;
          ctx.fillRect(g.x - 20, ty, g.w + 40, h - ty);
          ctx.fillStyle = rgba(scale(hex('#8a6b52'), 0.5 + p.light * 0.5), 0.7);
          ctx.fillRect(g.x - 20, ty, g.w + 40, 3);
        } else if (style === 'house' || style === 'cabin' || style === 'arched') {
          ctx.fillStyle = rgba(scale(wall, 1.2));
          ctx.fillRect(g.x - 24, below + 4, g.w + 48, 14);
          ctx.fillStyle = rgba(scale(wall, 0.4), 0.6);
          ctx.fillRect(g.x - 24, below + 18, g.w + 48, 6);
        } else if (style === 'cafe') {
          const cy = below + 10;
          const cg = ctx.createLinearGradient(0, cy, 0, h);
          cg.addColorStop(0, rgba(scale(hex('#6a4a33'), 0.5 + p.light * 0.4 + p.lamps * 0.2)));
          cg.addColorStop(1, rgba(scale(hex('#2b1d14'), 0.9)));
          ctx.fillStyle = cg;
          ctx.fillRect(0, cy, w, h - cy);
          ctx.fillStyle = rgba(hex('#a37b58'), 0.45);
          ctx.fillRect(0, cy, w, 2);
          // Cup and saucer.
          const cx = w * 0.72;
          const sz = Math.min(w, h) * 0.07;
          this.cup = { x: cx, y: cy, s: sz };
          ctx.fillStyle = rgba(scale(hex('#d9cfc0'), 0.35 + p.lamps * 0.35 + p.light * 0.3));
          ctx.beginPath();
          ctx.ellipse(cx, cy + sz * 0.05, sz * 1.1, sz * 0.18, 0, 0, TAU);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(cx - sz * 0.6, cy - sz * 1.0);
          ctx.lineTo(cx + sz * 0.6, cy - sz * 1.0);
          ctx.quadraticCurveTo(cx + sz * 0.6, cy, cx, cy);
          ctx.quadraticCurveTo(cx - sz * 0.6, cy, cx - sz * 0.6, cy - sz * 1.0);
          ctx.fill();
          ctx.lineWidth = sz * 0.12;
          ctx.strokeStyle = ctx.fillStyle;
          ctx.beginPath();
          ctx.arc(cx + sz * 0.68, cy - sz * 0.6, sz * 0.24, -1.2, 1.2);
          ctx.stroke();
          // Small plant.
          const px = w * 0.12;
          ctx.fillStyle = rgba(scale(hex('#3d2a1e'), 0.8));
          ctx.fillRect(px - sz * 0.4, cy - sz * 0.8, sz * 0.8, sz * 0.8);
          ctx.fillStyle = rgba(scale(hex('#2f4a2c'), 0.6 + p.light * 0.4));
          for (let i = 0; i < 7; i++) {
            ctx.beginPath();
            ctx.ellipse(px + (rand() - 0.5) * sz, cy - sz * (1.1 + rand() * 0.8), sz * 0.15, sz * 0.4, (rand() - 0.5) * 1.6, 0, TAU);
            ctx.fill();
          }
        } else if (style === 'windshield') {
          this.drawDashboard(ctx, env, g);
        }
        if (this.o.grille) this.drawGrille(ctx, env, g);
        if (this.o.curtains) this.drawCurtains(ctx, env, g);
      }
    }

    if (lit && this.o.glow) {
      const gl = this.o.glow;
      ctx.globalCompositeOperation = 'source-atop';
      radialGlow(ctx, gl.x * w, gl.y * h, Math.max(w, h) * 0.9, gl.color, gl.strength, 0.2);
      ctx.globalCompositeOperation = 'source-over';
    }
    return canvas;
  }

  private drawShelves(ctx: Canvas2D, env: PrepareEnv, g: GlassRect) {
    const { w, h, palette: p } = env;
    const rand = mulberry32(99);
    const wood = scale(hex('#3a271b'), 0.7 + p.light * 0.3);
    const spines = [hex('#6b2e2a'), hex('#2f4b3a'), hex('#5a4a2e'), hex('#2d3a52'), hex('#7a5a3a'), hex('#4a2f3f')];
    const sides: [number, number][] = [
      [0, g.x - 40],
      [g.x + g.w + 40, w],
    ];
    const shelfH = h / 6;
    for (const [x0, x1] of sides) {
      if (x1 - x0 < 30) continue;
      ctx.fillStyle = rgba(scale(wood, 0.6));
      ctx.fillRect(x0, 0, x1 - x0, h);
      for (let y = shelfH * 0.6; y < h; y += shelfH) {
        let x = x0 + 6;
        while (x < x1 - 8) {
          const bw = 6 + rand() * 12;
          const bh = shelfH * (0.55 + rand() * 0.35);
          const c = spines[Math.floor(rand() * spines.length)]!;
          ctx.fillStyle = rgba(scale(c, 0.4 + p.light * 0.3 + p.lamps * 0.25));
          if (rand() < 0.08) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(-0.25);
            ctx.fillRect(0, -bh, bw, bh);
            ctx.restore();
            x += bw + 6;
          } else {
            ctx.fillRect(x, y - bh, bw, bh);
            x += bw + 0.5;
          }
        }
        ctx.fillStyle = rgba(wood);
        ctx.fillRect(x0, y, x1 - x0, 7);
      }
    }
  }

  private drawGrille(ctx: Canvas2D, env: PrepareEnv, g: GlassRect) {
    const iron = scale(hex('#1a1a1c'), 0.8 + env.palette.light * 0.4);
    ctx.strokeStyle = rgba(iron, 0.95);
    ctx.lineWidth = 3;
    const step = Math.max(28, g.w / 14);
    ctx.beginPath();
    for (let x = g.x + step; x < g.x + g.w; x += step) {
      ctx.moveTo(x, g.y);
      ctx.lineTo(x, g.y + g.h);
    }
    for (const k of [0.33, 0.66]) {
      ctx.moveTo(g.x, g.y + g.h * k);
      ctx.lineTo(g.x + g.w, g.y + g.h * k);
    }
    ctx.stroke();
    // Simple decorative arcs between bars.
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = g.x; x < g.x + g.w - step / 2; x += step) {
      for (const k of [0.33, 0.66]) {
        ctx.moveTo(x + step, g.y + g.h * k);
        ctx.arc(x + step / 2, g.y + g.h * k, step / 2, 0, Math.PI, true);
      }
    }
    ctx.stroke();
  }

  private drawCurtains(ctx: Canvas2D, env: PrepareEnv, g: GlassRect) {
    const { h, palette: p } = env;
    const cloth = scale(hex('#6e5a44'), 0.35 + p.light * 0.35 + p.lamps * 0.2);
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? g.x - 40 : g.x + g.w - g.w * 0.08;
      const cw = g.w * 0.08 + 40;
      const cg = ctx.createLinearGradient(x0, 0, x0 + cw, 0);
      for (let i = 0; i <= 6; i++) cg.addColorStop(i / 6, rgba(scale(cloth, i % 2 ? 0.7 : 1.05)));
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(x0, g.y - 30);
      ctx.lineTo(x0 + cw, g.y - 30);
      ctx.quadraticCurveTo(x0 + cw * (side < 0 ? 0.6 : 0.4), g.y + g.h * 0.6, x0 + cw * (side < 0 ? 0.8 : 0.2), h);
      ctx.lineTo(x0 + (side < 0 ? 0 : cw), h);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawDashboard(ctx: Canvas2D, env: PrepareEnv, g: GlassRect) {
    const { w, h, palette: p } = env;
    const dash = scale(hex('#1d1c1f'), 0.7 + p.light * 0.3);
    ctx.fillStyle = rgba(dash);
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, g.y + g.h * 0.96);
    ctx.quadraticCurveTo(w * 0.5, g.y + g.h * 0.86, w, g.y + g.h * 0.96);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    // Instrument glow at night.
    if (p.lamps > 0.3) radialGlow(ctx, w * 0.25, g.y + g.h + h * 0.05, w * 0.06, hex('#7ab8ff'), 0.25 * p.lamps);
    // Rear-view mirror.
    ctx.fillStyle = rgba(scale(dash, 0.8));
    roundRect(ctx, w * 0.44, g.y + 4, w * 0.12, h * 0.05, 8);
    ctx.fill();
    ctx.fillRect(w * 0.497, g.y - 2, w * 0.006, 8);
  }

  private drawVeranda(ctx: Canvas2D, env: PrepareEnv) {
    const { w, h, palette: p } = env;
    const tin = mix(hex('#8b9196'), p.haze, 0.2);
    const roofY = h * 0.1;
    this.roofY = roofY;
    const period = 26;
    // Corrugated tin edge.
    const rg = ctx.createLinearGradient(0, 0, 0, roofY + 10);
    rg.addColorStop(0, rgba(scale(tin, 0.35 + p.light * 0.3)));
    rg.addColorStop(1, rgba(scale(tin, 0.55 + p.light * 0.35)));
    ctx.fillStyle = rgba(scale(tin, 0.35));
    ctx.fillRect(0, 0, w, roofY);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    this.drips = [];
    for (let x = 0; x <= w + period; x += period / 2) {
      const valley = Math.round(x / (period / 2)) % 2 === 1;
      ctx.lineTo(x, roofY + (valley ? 8 : 0));
      if (valley) this.drips.push(x);
    }
    ctx.lineTo(w, 0);
    ctx.closePath();
    ctx.fill();
    // Rafter shadow line.
    ctx.fillStyle = rgba(scale(tin, 0.2), 0.8);
    ctx.fillRect(0, roofY - 4, w, 3);
    // Bamboo posts.
    const post = mix(hex('#5d4a32'), p.land, 0.4);
    for (const px of [w * 0.05, w * 0.95]) {
      const pg = ctx.createLinearGradient(px - 10, 0, px + 10, 0);
      pg.addColorStop(0, rgba(scale(post, 0.6)));
      pg.addColorStop(0.5, rgba(scale(post, 1.1)));
      pg.addColorStop(1, rgba(scale(post, 0.5)));
      ctx.fillStyle = pg;
      ctx.fillRect(px - 10, roofY, 20, h);
      ctx.fillStyle = rgba(scale(post, 0.4));
      for (let y = roofY + 60; y < h; y += 90) ctx.fillRect(px - 10, y, 20, 3);
    }
    // Packed-earth floor edge.
    this.floorY = h * 0.93;
    const fg = ctx.createLinearGradient(0, this.floorY, 0, h);
    fg.addColorStop(0, rgba(mix(hex('#6d5038'), p.land, 0.4)));
    fg.addColorStop(1, rgba(scale(hex('#3a2a1e'), 0.8)));
    ctx.fillStyle = fg;
    ctx.fillRect(0, this.floorY, w, h - this.floorY);
  }

  private drawBow(ctx: Canvas2D, env: PrepareEnv) {
    const { w, h, palette: p } = env;
    const wood = scale(hex('#4a3422'), 0.45 + p.light * 0.45);
    const tip = h * 0.72;
    ctx.fillStyle = rgba(wood);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, tip);
    ctx.quadraticCurveTo(w * 0.85, h * 0.82, w * 1.05, h);
    ctx.lineTo(-w * 0.05, h);
    ctx.quadraticCurveTo(w * 0.15, h * 0.82, w * 0.5, tip);
    ctx.fill();
    // Planks and gunwales.
    ctx.strokeStyle = rgba(scale(wood, 0.6));
    ctx.lineWidth = 2;
    for (let i = 1; i < 6; i++) {
      const k = i / 6;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, tip + (h - tip) * k * 0.3);
      ctx.quadraticCurveTo(w * (0.5 + 0.35 * (1 - k * 0.3)), h * (0.82 + k * 0.05), w * 1.05, h);
      ctx.moveTo(w * 0.5, tip + (h - tip) * k * 0.3);
      ctx.quadraticCurveTo(w * (0.5 - 0.35 * (1 - k * 0.3)), h * (0.82 + k * 0.05), -w * 0.05, h);
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(mix(wood, p.skyBottom, 0.3), 0.8);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, tip);
    ctx.quadraticCurveTo(w * 0.85, h * 0.82, w * 1.05, h);
    ctx.moveTo(w * 0.5, tip);
    ctx.quadraticCurveTo(w * 0.15, h * 0.82, -w * 0.05, h);
    ctx.stroke();
  }

  draw(ctx: Canvas2D, f: FrameState) {
    if (!this.unlit) return;
    let dy = 0;
    if (this.o.style === 'bow') dy = Math.sin(phase(f, 0.12) * TAU) * 4 * f.motion + Math.sin(phase(f, 0.31) * TAU) * 1.5 * f.motion;
    if (this.o.style === 'veranda') this.drawDrips(ctx, f);
    ctx.drawImage(this.unlit, 0, dy, this.w, this.h);
    if (this.lit && this.o.glow) {
      const k = this.o.glow.flicker ? 0.55 + f.flicker * 0.45 : 1;
      ctx.globalAlpha = Math.min(1, k * (0.35 + f.palette.lamps * 0.65));
      ctx.drawImage(this.lit, 0, dy, this.w, this.h);
      ctx.globalAlpha = 1;
    }
    if (this.leds.length) {
      for (const l of this.leds) {
        const on = (phase(f, 0.4) + l.off) % 1 < 0.6;
        ctx.fillStyle = rgba(l.c, on ? 0.9 : 0.2);
        ctx.fillRect(l.x, l.y, 4, 4);
      }
    }
    if (this.cup) this.drawSteam(ctx, f);
  }

  private drawDrips(ctx: Canvas2D, f: FrameState) {
    // Streams of water off each corrugation valley; heavier with more rain.
    const rain = f.rain;
    if (rain < 0.05) return;
    ctx.strokeStyle = `rgba(210,222,235,${0.12 + rain * 0.2})`;
    ctx.lineWidth = 0.8 + rain * 0.8;
    const fall = this.floorY - this.roofY;
    const ph = phase(f, 2.2);
    ctx.setLineDash([6 + rain * 14, 22 - rain * 8]);
    ctx.lineDashOffset = -ph * 48;
    ctx.beginPath();
    for (let i = 0; i < this.drips.length; i++) {
      if (i % (rain > 0.6 ? 3 : 5) !== 0) continue;
      const x = this.drips[i]!;
      ctx.moveTo(x, this.roofY + 8);
      ctx.lineTo(x + 1, this.roofY + 8 + fall);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawSteam(ctx: Canvas2D, f: FrameState) {
    const c = this.cup!;
    ctx.strokeStyle = 'rgba(235,230,220,0.12)';
    ctx.lineWidth = c.s * 0.12;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const ph = (phase(f, 0.18) + i / 3) % 1;
      const y0 = c.y - c.s * 1.1;
      ctx.globalAlpha = Math.sin(ph * Math.PI);
      ctx.beginPath();
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const x = c.x + (i - 1) * c.s * 0.25 + Math.sin(t * 5 + ph * TAU) * c.s * 0.18;
        const y = y0 - t * c.s * 2.2 - ph * c.s * 0.6;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  dispose() {
    releaseSurface(this.unlit);
    releaseSurface(this.lit);
    this.unlit = null;
    this.lit = null;
  }
}
