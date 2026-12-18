import { hex, mix, rgba, scale, type RGB } from '@/lib/color';
import { mulberry32 } from '@/lib/rng';
import { makeSurface, phase, radialGlow, releaseSurface, scrollOffset } from '../canvas';
import { depthColor } from '../palettes';
import type { AnyCanvas, Canvas2D, FrameState, Layer, PrepareEnv } from '../types';

const TAU = Math.PI * 2;

// ─── Particles ──────────────────────────────────────────────────────────────

export interface ParticleOptions {
  kind: 'fireflies' | 'embers' | 'bubbles' | 'birds' | 'fish';
  count: number;
  /** Area as fractions: [x0, y0, x1, y1]. */
  area: [number, number, number, number];
  seed: number;
  color?: RGB;
  size?: number;
}

interface P {
  x: number;
  y: number;
  a: number;
  b: number;
  rate: number;
  off: number;
  s: number;
}

/** Stateless particles: each position is a pure function of time, so they loop. */
export class ParticleLayer implements Layer {
  private ps: P[] = [];
  constructor(private o: ParticleOptions) {}

  prepare(env: PrepareEnv) {
    const rand = mulberry32(this.o.seed);
    const n = Math.max(1, Math.round(this.o.count * (0.35 + env.detail * 0.65)));
    this.ps = Array.from({ length: n }, () => ({
      x: rand(),
      y: rand(),
      a: rand(),
      b: rand(),
      rate: 0.6 + rand() * 0.8,
      off: rand(),
      s: 0.6 + rand() * 0.8,
    }));
  }

  draw(ctx: Canvas2D, f: FrameState) {
    const [ax0, ay0, ax1, ay1] = this.o.area;
    const X = (u: number) => (ax0 + (ax1 - ax0) * u) * f.w;
    const Y = (v: number) => (ay0 + (ay1 - ay0) * v) * f.h;
    const size = this.o.size ?? 1;
    switch (this.o.kind) {
      case 'fireflies': {
        const c = this.o.color ?? hex('#d8ff8a');
        ctx.globalCompositeOperation = 'lighter';
        for (const p of this.ps) {
          const ph = phase(f, 0.03 * p.rate);
          const x = X(p.x + 0.05 * Math.sin((ph + p.a) * TAU) + 0.02 * Math.sin((ph * 3 + p.b) * TAU));
          const y = Y(p.y + 0.06 * Math.sin((ph * 2 + p.b) * TAU));
          const blink = Math.max(0, Math.sin((phase(f, 0.25 * p.rate) + p.off) * TAU));
          radialGlow(ctx, x, y, 9 * size * p.s, c, 0.5 * blink * blink);
          ctx.fillStyle = rgba(c, 0.9 * blink);
          ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
        }
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 'embers': {
        const c = this.o.color ?? hex('#ffae5c');
        ctx.globalCompositeOperation = 'lighter';
        for (const p of this.ps) {
          const ph = (phase(f, 0.25 * p.rate) + p.off) % 1;
          const x = X(p.x + (ph * 0.3) * Math.sin((p.a + ph) * TAU) * 0.6);
          const y = Y(1 - ph);
          const a = (1 - ph) * (ph < 0.1 ? ph * 10 : 1);
          ctx.fillStyle = rgba(mix(c, hex('#ffe9b0'), p.b * 0.4), a * 0.9);
          const r = (1.2 + p.s) * size * (1 - ph * 0.6);
          ctx.fillRect(x, y, r, r);
        }
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 'bubbles': {
        ctx.strokeStyle = 'rgba(220,240,255,0.45)';
        ctx.lineWidth = 1;
        for (const p of this.ps) {
          const ph = (phase(f, 0.06 * p.rate) + p.off) % 1;
          const x = X(p.x + 0.01 * Math.sin((ph * 8 + p.a) * TAU));
          const y = Y(1 - ph);
          const r = (1.5 + p.s * 3) * size;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, TAU);
          ctx.stroke();
        }
        break;
      }
      case 'birds': {
        // A loose flock that crosses once per cycle.
        const c = this.o.color ?? scale(f.palette.land, 0.9);
        ctx.strokeStyle = rgba(c, 0.8);
        ctx.lineWidth = 1.3;
        const ph = phase(f, 1 / 45);
        for (const p of this.ps) {
          const t = (ph + p.off * 0.08) * 1.4 - 0.2;
          if (t < -0.1 || t > 1.1) continue;
          const x = X(t + p.a * 0.08);
          const y = Y(p.y * 0.4 + 0.3 + Math.sin(t * 5 + p.b * 6) * 0.04);
          const flap = Math.sin((phase(f, 2.5 * p.rate) + p.off) * TAU);
          const wspan = 5 * size * p.s;
          ctx.beginPath();
          ctx.moveTo(x - wspan, y - flap * wspan * 0.6);
          ctx.quadraticCurveTo(x - wspan * 0.4, y - 1, x, y);
          ctx.quadraticCurveTo(x + wspan * 0.4, y - 1, x + wspan, y - flap * wspan * 0.6);
          ctx.stroke();
        }
        break;
      }
      case 'fish': {
        const c = this.o.color ?? scale(f.palette.land, 1.6);
        ctx.fillStyle = rgba(c, 0.7);
        for (const p of this.ps) {
          const dir = p.b < 0.5 ? 1 : -1;
          const ph = (phase(f, 0.02 * p.rate) + p.off) % 1;
          const u = dir > 0 ? ph * 1.2 - 0.1 : 1.1 - ph * 1.2;
          const x = X(u);
          const y = Y(p.y + 0.02 * Math.sin((ph * 6 + p.a) * TAU));
          const len = (10 + p.s * 16) * size;
          const wag = Math.sin((phase(f, 1.5) + p.off) * TAU) * 0.25;
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(dir, 1);
          ctx.beginPath();
          ctx.ellipse(0, 0, len * 0.5, len * 0.18, 0, 0, TAU);
          ctx.moveTo(-len * 0.45, 0);
          ctx.lineTo(-len * 0.8, -len * (0.18 + wag));
          ctx.lineTo(-len * 0.8, len * (0.18 - wag));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        break;
      }
    }
  }
}

// ─── Campfire ───────────────────────────────────────────────────────────────

export class FireLayer implements Layer {
  constructor(private o: { x: number; y: number; size: number }) {}
  prepare() {}
  draw(ctx: Canvas2D, f: FrameState) {
    const x = this.o.x * f.w;
    const y = this.o.y * f.h;
    const s = this.o.size * Math.min(f.w, f.h);
    const fl = f.flicker;
    // Light pooled on the sand.
    ctx.globalCompositeOperation = 'lighter';
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.32);
    radialGlow(ctx, 0, 0, s * 6, hex('#ff8a3c'), 0.32 + fl * 0.1);
    ctx.restore();
    radialGlow(ctx, x, y - s * 0.6, s * 3.5, hex('#ff9d4a'), 0.22 + fl * 0.08);
    ctx.globalCompositeOperation = 'source-over';
    // Logs.
    ctx.fillStyle = '#1b120d';
    ctx.save();
    ctx.translate(x, y);
    for (const a of [-0.35, 0.3, 0.05]) {
      ctx.save();
      ctx.rotate(a);
      ctx.fillRect(-s * 0.7, -s * 0.07, s * 1.4, s * 0.14);
      ctx.restore();
    }
    ctx.restore();
    // Flames: a few tongues, additive.
    ctx.globalCompositeOperation = 'lighter';
    const tongues = 7;
    for (let i = 0; i < tongues; i++) {
      const u = i / (tongues - 1) - 0.5;
      const ph = phase(f, 1.3 + i * 0.17);
      const ph2 = phase(f, 0.7 + i * 0.11);
      const hgt = s * (1.1 - Math.abs(u) * 1.1) * (0.75 + 0.25 * Math.sin((ph + i * 0.3) * TAU) + 0.15 * Math.sin(ph2 * TAU));
      const bx = x + u * s * 0.9;
      const sway = Math.sin((ph2 + i) * TAU) * s * 0.12;
      const wdt = s * 0.22;
      const g = ctx.createLinearGradient(bx, y, bx, y - hgt);
      g.addColorStop(0, 'rgba(255,220,140,0.85)');
      g.addColorStop(0.35, 'rgba(255,150,60,0.6)');
      g.addColorStop(1, 'rgba(200,50,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx - wdt, y);
      ctx.quadraticCurveTo(bx - wdt * 0.8, y - hgt * 0.55, bx + sway, y - hgt);
      ctx.quadraticCurveTo(bx + wdt * 0.8, y - hgt * 0.55, bx + wdt, y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

// ─── Planet ─────────────────────────────────────────────────────────────────

export class PlanetLayer implements Layer {
  private surf: AnyCanvas | null = null;
  private r = 0;
  private cx = 0;
  private cy = 0;
  private bandW = 0;
  private bands: AnyCanvas | null = null;
  constructor(private o: { x: number; y: number; r: number; seed: number }) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    const { w, h, scale: s } = env;
    this.r = this.o.r * Math.max(w, h);
    this.cx = this.o.x * w;
    this.cy = this.o.y * h;
    const r = this.r;
    // Surface texture strip that rotates under a fixed lighting mask.
    this.bandW = Math.ceil(r * 4);
    const bands = makeSurface(this.bandW, r * 2, Math.min(s, 1));
    const rand = mulberry32(this.o.seed);
    const ocean = hex('#1f4f7a');
    bands.ctx.fillStyle = rgba(ocean);
    bands.ctx.fillRect(0, 0, this.bandW, r * 2);
    for (let i = 0; i < 40; i++) {
      const lx = rand() * this.bandW;
      const ly = r * 2 * (0.15 + rand() * 0.7);
      const lr = r * (0.08 + rand() * 0.25);
      for (const dx of [-this.bandW, 0, this.bandW]) {
        radialGlow(bands.ctx, lx + dx, ly, lr, rand() < 0.5 ? hex('#4d6b3c') : hex('#8a7a55'), 0.85, 0.6);
      }
    }
    for (let i = 0; i < 60; i++) {
      const lx = rand() * this.bandW;
      const ly = r * 2 * rand();
      for (const dx of [-this.bandW, 0, this.bandW]) {
        bands.ctx.fillStyle = 'rgba(240,244,250,0.35)';
        bands.ctx.beginPath();
        bands.ctx.ellipse(lx + dx, ly, r * (0.1 + rand() * 0.25), r * 0.025, 0, 0, TAU);
        bands.ctx.fill();
      }
    }
    this.bands = bands.canvas;
    // Lighting mask: day side to night side, plus atmosphere rim.
    const surf = makeSurface(r * 2.4, r * 2.4, s);
    const c = r * 1.2;
    const lg = surf.ctx.createRadialGradient(c - r * 0.6, c - r * 0.5, r * 0.2, c, c, r * 1.05);
    lg.addColorStop(0, 'rgba(0,0,0,0)');
    lg.addColorStop(0.55, 'rgba(0,0,0,0.25)');
    lg.addColorStop(0.85, 'rgba(2,4,10,0.85)');
    lg.addColorStop(1, 'rgba(2,4,10,0.97)');
    surf.ctx.fillStyle = lg;
    surf.ctx.beginPath();
    surf.ctx.arc(c, c, r, 0, TAU);
    surf.ctx.fill();
    surf.ctx.strokeStyle = 'rgba(120,180,255,0.55)';
    surf.ctx.lineWidth = r * 0.025;
    surf.ctx.beginPath();
    surf.ctx.arc(c, c, r * 1.005, Math.PI * 0.75, Math.PI * 1.65);
    surf.ctx.stroke();
    radialGlow(surf.ctx, c - r * 0.3, c - r * 0.3, r * 1.2, hex('#3a7bd5'), 0.12);
    this.surf = surf.canvas;
  }

  draw(ctx: Canvas2D, f: FrameState) {
    if (!this.surf || !this.bands) return;
    const r = this.r;
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, r, 0, TAU);
    ctx.clip();
    const off = scrollOffset(f, this.bandW, 3);
    let x = this.cx - r - off;
    while (x < this.cx + r) {
      ctx.drawImage(this.bands, x, this.cy - r, this.bandW, r * 2);
      x += this.bandW;
    }
    ctx.restore();
    ctx.drawImage(this.surf, this.cx - r * 1.2, this.cy - r * 1.2, r * 2.4, r * 2.4);
  }

  dispose() {
    releaseSurface(this.surf);
    releaseSurface(this.bands);
    this.surf = null;
    this.bands = null;
  }
}

// ─── Underwater ─────────────────────────────────────────────────────────────

/** Water column, sun shafts and swaying kelp. */
export class UnderwaterLayer implements Layer {
  private base: AnyCanvas | null = null;
  private kelp: { x: number; h: number; w: number; off: number; depth: number }[] = [];
  constructor(private o: { seed: number }) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    const { w, h, palette: p, scale: s } = env;
    const { canvas, ctx } = makeSurface(w, h, s);
    const surfaceCol = mix(hex('#5fc6d9'), p.skyBottom, 0.25);
    const deep = mix(hex('#06223a'), p.land, 0.3);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgba(scale(surfaceCol, 0.5 + p.light * 0.5)));
    g.addColorStop(0.45, rgba(mix(surfaceCol, deep, 0.6)));
    g.addColorStop(1, rgba(deep));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    this.base = canvas;
    const rand = mulberry32(this.o.seed);
    this.kelp = Array.from({ length: Math.round(10 + env.detail * 12) }, () => ({
      x: rand(),
      h: 0.25 + rand() * 0.45,
      w: 3 + rand() * 5,
      off: rand(),
      depth: rand(),
    })).sort((a, b) => b.depth - a.depth);
  }

  draw(ctx: Canvas2D, f: FrameState) {
    if (!this.base) return;
    ctx.drawImage(this.base, 0, 0, f.w, f.h);
    const p = f.palette;
    // Sun shafts.
    ctx.globalCompositeOperation = 'lighter';
    const rays = 7;
    for (let i = 0; i < rays; i++) {
      const ph = phase(f, 0.03 + i * 0.004);
      const x = f.w * (0.1 + (i / rays) * 0.9) + Math.sin((ph + i * 0.37) * TAU) * f.w * 0.03;
      const a = (0.05 + 0.04 * Math.sin((ph * 2 + i * 0.2) * TAU)) * (0.3 + p.light * 0.7);
      const g = ctx.createLinearGradient(x, 0, x + f.w * 0.15, f.h * 0.9);
      g.addColorStop(0, `rgba(200,240,255,${a})`);
      g.addColorStop(1, 'rgba(200,240,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - 20, 0);
      ctx.lineTo(x + 40, 0);
      ctx.lineTo(x + f.w * 0.22, f.h);
      ctx.lineTo(x + f.w * 0.08, f.h);
      ctx.closePath();
      ctx.fill();
    }
    // Caustic shimmer at the surface.
    ctx.strokeStyle = `rgba(220,250,255,${0.12 + p.light * 0.1})`;
    ctx.lineWidth = 1.2;
    const cph = phase(f, 0.08);
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let x = 0; x <= f.w; x += 12) {
        const y = 8 + k * 9 + Math.sin(x * 0.03 + (cph + k * 0.3) * TAU) * 4 + Math.sin(x * 0.011 - cph * TAU) * 3;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    // Kelp.
    const sway = phase(f, 0.07);
    for (const k of this.kelp) {
      const col = mix(hex('#0e3b2c'), hex('#2f6e74'), k.depth * 0.7);
      ctx.strokeStyle = rgba(col, 0.9);
      ctx.lineWidth = k.w * (1 - k.depth * 0.5);
      ctx.lineCap = 'round';
      const bx = k.x * f.w;
      const by = f.h;
      const top = f.h * (1 - k.h);
      const s1 = Math.sin((sway + k.off) * TAU) * 25;
      const s2 = Math.sin((sway * 2 + k.off) * TAU) * 15;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.bezierCurveTo(bx + s2, by - (by - top) * 0.35, bx + s1, by - (by - top) * 0.7, bx + s1 * 1.4, top);
      ctx.stroke();
    }
  }

  dispose() {
    releaseSurface(this.base);
    this.base = null;
  }
}

// ─── Road (windshield view) ────────────────────────────────────────────────

/** A two-lane road in perspective with dashes and roadside posts rushing past. */
export class RoadLayer implements Layer {
  constructor(private o: { horizon: number; seed: number }) {}
  prepare() {}

  draw(ctx: Canvas2D, f: FrameState) {
    const p = f.palette;
    const hy = this.o.horizon * f.h;
    const cx = f.w * 0.52;
    const bottomW = f.w * 1.1;
    const asphalt = mix(hex('#2b2b2e'), p.haze, 0.2);
    // Road surface
    const g = ctx.createLinearGradient(0, hy, 0, f.h);
    g.addColorStop(0, rgba(mix(asphalt, p.haze, 0.6)));
    g.addColorStop(1, rgba(scale(asphalt, 0.6 + p.light * 0.4)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - 3, hy);
    ctx.lineTo(cx + 3, hy);
    ctx.lineTo(cx + bottomW / 2, f.h);
    ctx.lineTo(cx - bottomW / 2, f.h);
    ctx.closePath();
    ctx.fill();

    // Edge lines.
    ctx.strokeStyle = rgba(mix(hex('#e8e4d8'), p.haze, 0.3), 0.55);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 2, hy);
    ctx.lineTo(cx - bottomW * 0.44, f.h);
    ctx.moveTo(cx + 2, hy);
    ctx.lineTo(cx + bottomW * 0.44, f.h);
    ctx.stroke();

    // Dashes and posts at depth z, moving towards us.
    const ph = phase(f, 1.2 * f.speed);
    const focal = f.h - hy;
    const dashCol = rgba(mix(hex('#f0d890'), p.haze, 0.2), 0.85);
    const postCol = rgba(depthColor(p, 0.1));
    for (let i = 12; i >= 0; i--) {
      const z = i + 1 - ph;
      if (z <= 0.05) continue;
      const k = 1 / z;
      const y = hy + focal * k;
      const yNext = hy + focal / (z + 0.45);
      if (y > f.h + 40) continue;
      // Centre dash
      const halfNear = (bottomW / 2) * k * 0.03;
      ctx.fillStyle = dashCol;
      ctx.beginPath();
      ctx.moveTo(cx - halfNear, y);
      ctx.lineTo(cx + halfNear, y);
      ctx.lineTo(cx + halfNear * 0.6, yNext);
      ctx.lineTo(cx - halfNear * 0.6, yNext);
      ctx.closePath();
      ctx.fill();
      // Posts on both shoulders
      const postX = (bottomW / 2) * 1.08 * k;
      const postH = focal * k * 0.35;
      ctx.fillStyle = postCol;
      ctx.fillRect(cx - postX - 1.5 * k * 4, y - postH, Math.max(1, 3 * k * 4), postH);
      ctx.fillRect(cx + postX, y - postH, Math.max(1, 3 * k * 4), postH);
      if (p.lamps > 0.5) {
        // Reflectors catching the headlights.
        ctx.fillStyle = `rgba(255,190,120,${0.8 * p.lamps})`;
        ctx.fillRect(cx - postX - 1.5 * k * 4, y - postH * 0.9, Math.max(1, 3 * k * 4), Math.max(1, postH * 0.08));
        ctx.fillRect(cx + postX, y - postH * 0.9, Math.max(1, 3 * k * 4), Math.max(1, postH * 0.08));
      }
    }
    if (p.lamps > 0.5) {
      // Headlight pool
      ctx.globalCompositeOperation = 'lighter';
      ctx.save();
      ctx.translate(cx, f.h * 0.92);
      ctx.scale(1, 0.35);
      radialGlow(ctx, 0, 0, f.w * 0.4, hex('#fff1cf'), 0.22 * p.lamps);
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}

// ─── Boats ──────────────────────────────────────────────────────────────────

export class BoatLayer implements Layer {
  private boats: { x: number; y: number; s: number; style: 'sail' | 'fishing'; off: number }[] = [];
  constructor(private o: { y: [number, number]; count: number; style: 'sail' | 'fishing'; drift: number; seed: number; depth: number; size?: number }) {}

  prepare() {
    const rand = mulberry32(this.o.seed);
    this.boats = Array.from({ length: this.o.count }, () => ({
      x: rand(),
      y: this.o.y[0] + rand() * (this.o.y[1] - this.o.y[0]),
      s: 0.6 + rand() * 0.8,
      style: this.o.style,
      off: rand(),
    })).sort((a, b) => a.y - b.y);
  }

  draw(ctx: Canvas2D, f: FrameState) {
    const span = f.w + 200;
    const off = scrollOffset(f, span, this.o.drift);
    for (const b of this.boats) {
      const persp = 0.4 + ((b.y - this.o.y[0]) / Math.max(0.001, this.o.y[1] - this.o.y[0])) * 0.8;
      const size = 22 * b.s * persp * (f.h / 700) * (this.o.size ?? 1);
      let x = (b.x * span - off * persp) % span;
      if (x < 0) x += span;
      x -= 100;
      const bob = Math.sin((phase(f, 0.15) + b.off) * TAU) * size * 0.05;
      const y = b.y * f.h + bob;
      const col = rgba(depthColor(f.palette, this.o.depth * (1 - persp * 0.5)));
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      // Hull: a shallow crescent.
      ctx.beginPath();
      ctx.moveTo(x - size * 1.4, y - size * 0.25);
      ctx.quadraticCurveTo(x, y + size * 0.35, x + size * 1.4, y - size * 0.3);
      ctx.lineTo(x + size * 1.1, y - size * 0.1);
      ctx.quadraticCurveTo(x, y + size * 0.1, x - size * 1.1, y - size * 0.05);
      ctx.closePath();
      ctx.fill();
      if (b.style === 'sail') {
        ctx.lineWidth = Math.max(1, size * 0.06);
        ctx.beginPath();
        ctx.moveTo(x, y - size * 0.1);
        ctx.lineTo(x, y - size * 2.1);
        ctx.stroke();
        // Square-ish sail with a belly.
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.moveTo(x + size * 0.05, y - size * 2);
        ctx.quadraticCurveTo(x + size * 0.9, y - size * 1.4, x + size * 0.1, y - size * 0.4);
        ctx.lineTo(x - size * 0.8, y - size * 0.45);
        ctx.quadraticCurveTo(x - size * 0.4, y - size * 1.3, x - size * 0.7, y - size * 1.9);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        // Raised prow and a small cabin.
        ctx.beginPath();
        ctx.moveTo(x + size * 1.1, y - size * 0.2);
        ctx.lineTo(x + size * 1.6, y - size * 0.9);
        ctx.lineTo(x + size * 1.35, y - size * 0.2);
        ctx.fill();
        ctx.fillRect(x - size * 0.5, y - size * 0.55, size * 0.7, size * 0.35);
      }
    }
  }
}

/** Gentle haze band across the scene: valley mist, horizon fog. */
export class MistBandLayer implements Layer {
  private tile: AnyCanvas | null = null;
  private tw = 0;
  private th = 0;
  private y = 0;
  constructor(private o: { y: number; height: number; alpha: number; seed: number; drift?: number }) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    const { w, h, palette: p, scale: s } = env;
    this.tw = Math.ceil(w * 1.5);
    this.th = this.o.height * h;
    this.y = this.o.y * h - this.th / 2;
    const { canvas, ctx } = makeSurface(this.tw, this.th, Math.min(1, s));
    const rand = mulberry32(this.o.seed);
    const col = mix(p.haze, hex('#ffffff'), 0.15 * p.light);
    for (let i = 0; i < 26; i++) {
      const x = rand() * this.tw;
      const y = this.th * (0.3 + rand() * 0.4);
      const r = this.th * (0.4 + rand() * 0.6);
      for (const dx of [-this.tw, 0, this.tw]) radialGlow(ctx, x + dx, y, r, col, 0.35);
    }
    this.tile = canvas;
  }

  draw(ctx: Canvas2D, f: FrameState) {
    if (!this.tile) return;
    ctx.globalAlpha = this.o.alpha;
    const off = scrollOffset(f, this.tw, this.o.drift ?? 5);
    let x = -off;
    while (x < f.w) {
      ctx.drawImage(this.tile, x, this.y, this.tw, this.th);
      x += this.tw;
    }
    ctx.globalAlpha = 1;
  }

  dispose() {
    releaseSurface(this.tile);
    this.tile = null;
  }
}

