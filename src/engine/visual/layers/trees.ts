import { hex, mix, rgba, type RGB } from '@/lib/color';
import { mulberry32, pick } from '@/lib/rng';
import { drawTiled, makeSurface, radialGlow, releaseSurface, scrollOffset } from '../canvas';
import { depthColor } from '../palettes';
import type { AnyCanvas, Canvas2D, FrameState, Layer, PrepareEnv } from '../types';

export type TreeKind = 'pine' | 'round' | 'palm' | 'banana' | 'datepalm' | 'shade' | 'bamboo' | 'bush' | 'hut' | 'pole' | 'jhau';

export interface TreeOptions {
  /** Ground line as a fraction of height. */
  base: number;
  /** Typical tree height as a fraction of height. */
  height: number;
  /** Trees per 100 px of tile width. */
  density: number;
  kinds: TreeKind[];
  depth: number;
  seed: number;
  scroll?: number;
  tileMul?: number;
  /** Fill below the ground line with the silhouette colour. */
  ground?: boolean;
  /** Vertical jitter of each tree's base, fraction of height. */
  jitter?: number;
  snow?: boolean;
  color?: RGB;
  /** Utility poles with sagging wires at this spacing (px). */
  poles?: number;
}

type Ctx = Canvas2D;

function pine(ctx: Ctx, x: number, y: number, h: number, rand: () => number) {
  const w = h * (0.32 + rand() * 0.12);
  ctx.fillRect(x - h * 0.02, y - h * 0.15, h * 0.04, h * 0.15);
  const tiers = 4;
  ctx.beginPath();
  for (let i = 0; i < tiers; i++) {
    const ty = y - h * 0.12 - (i * h * 0.85) / tiers;
    const tw = w * (1 - i / (tiers + 0.6));
    ctx.moveTo(x - tw / 2, ty);
    ctx.lineTo(x, ty - h * 0.42);
    ctx.lineTo(x + tw / 2, ty);
  }
  ctx.fill();
}

function round(ctx: Ctx, x: number, y: number, h: number, rand: () => number) {
  ctx.fillRect(x - h * 0.03, y - h * 0.45, h * 0.06, h * 0.45);
  ctx.beginPath();
  const n = 5 + Math.floor(rand() * 4);
  for (let i = 0; i < n; i++) {
    const cx = x + (rand() - 0.5) * h * 0.5;
    const cy = y - h * (0.55 + rand() * 0.35);
    const r = h * (0.16 + rand() * 0.14);
    ctx.moveTo(cx + r, cy);
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }
  ctx.fill();
}

function shade(ctx: Ctx, x: number, y: number, h: number, rand: () => number) {
  // Tall, thin trunk with a flat umbrella canopy (tea garden shade trees).
  ctx.fillRect(x - h * 0.012, y - h * 0.8, h * 0.024, h * 0.8);
  ctx.beginPath();
  const n = 6;
  for (let i = 0; i < n; i++) {
    const cx = x + (i / (n - 1) - 0.5) * h * 0.7 + (rand() - 0.5) * 8;
    const cy = y - h * (0.85 + rand() * 0.08);
    ctx.ellipse(cx, cy, h * 0.14, h * 0.06, 0, 0, Math.PI * 2);
  }
  ctx.fill();
}

function palm(ctx: Ctx, x: number, y: number, h: number, rand: () => number) {
  const lean = (rand() - 0.5) * h * 0.35;
  const tx = x + lean;
  const ty = y - h;
  ctx.lineWidth = Math.max(1.5, h * 0.035);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + lean * 0.2, y - h * 0.5, tx, ty);
  ctx.stroke();
  const fronds = 7 + Math.floor(rand() * 3);
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + rand() * 0.3;
    const len = h * (0.32 + rand() * 0.12);
    const ex = tx + Math.cos(a) * len;
    const ey = ty + Math.sin(a) * len * 0.35 + len * 0.35;
    ctx.lineWidth = Math.max(1, h * 0.025);
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + Math.cos(a) * len * 0.6, ty - len * 0.2, ex, ey);
    ctx.stroke();
    // leaflets
    ctx.lineWidth = Math.max(0.6, h * 0.008);
    for (let k = 1; k < 7; k++) {
      const t = k / 7;
      const lx = tx + (ex - tx) * t;
      const ly = ty + (ey - ty) * t - Math.sin(t * Math.PI) * len * 0.2;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + Math.cos(a + 1.2) * len * 0.12, ly + len * 0.12);
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + Math.cos(a - 1.2) * len * 0.12, ly + len * 0.12);
      ctx.stroke();
    }
  }
}

function datepalm(ctx: Ctx, x: number, y: number, h: number, rand: () => number) {
  ctx.lineWidth = Math.max(1.5, h * 0.04);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + (rand() - 0.5) * h * 0.06, y - h);
  ctx.stroke();
  const tx = x;
  const ty = y - h;
  ctx.lineWidth = Math.max(1, h * 0.018);
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI + (i / 11) * Math.PI + (rand() - 0.5) * 0.2;
    const len = h * (0.22 + rand() * 0.08);
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + Math.cos(a) * len, ty + Math.sin(a) * len * 0.8 + len * 0.15);
    ctx.stroke();
  }
}

function banana(ctx: Ctx, x: number, y: number, h: number, rand: () => number) {
  ctx.fillRect(x - h * 0.04, y - h * 0.45, h * 0.08, h * 0.45);
  const leaves = 5 + Math.floor(rand() * 3);
  for (let i = 0; i < leaves; i++) {
    const a = -Math.PI / 2 + (rand() - 0.5) * 2.6;
    const len = h * (0.45 + rand() * 0.2);
    ctx.save();
    ctx.translate(x, y - h * 0.45);
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.25, -len * 0.5, len * 0.08, -len);
    ctx.quadraticCurveTo(-len * 0.2, -len * 0.5, 0, 0);
    ctx.fill();
    ctx.restore();
  }
}

function bamboo(ctx: Ctx, x: number, y: number, h: number, rand: () => number) {
  ctx.lineWidth = Math.max(1, h * 0.012);
  for (let i = 0; i < 7; i++) {
    const bx = x + (rand() - 0.5) * h * 0.2;
    const bend = (rand() - 0.3) * h * 0.25;
    ctx.beginPath();
    ctx.moveTo(bx, y);
    ctx.quadraticCurveTo(bx, y - h * 0.6, bx + bend, y - h * (0.85 + rand() * 0.2));
    ctx.stroke();
  }
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const cx = x + (rand() - 0.4) * h * 0.4;
    const cy = y - h * (0.45 + rand() * 0.5);
    ctx.ellipse(cx, cy, h * 0.09, h * 0.035, rand(), 0, Math.PI * 2);
  }
  ctx.fill();
}

function bush(ctx: Ctx, x: number, y: number, h: number, rand: () => number) {
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const r = h * (0.15 + rand() * 0.12);
    ctx.moveTo(x + (rand() - 0.5) * h * 0.5 + r, y - r * 0.6);
    ctx.arc(x + (rand() - 0.5) * h * 0.5, y - r * 0.6, r, 0, Math.PI * 2);
  }
  ctx.fill();
}

function jhau(ctx: Ctx, x: number, y: number, h: number, rand: () => number) {
  // Casuarina: tall, wispy, conical.
  ctx.fillRect(x - h * 0.012, y - h * 0.9, h * 0.024, h * 0.9);
  ctx.lineWidth = Math.max(0.8, h * 0.01);
  for (let i = 0; i < 18; i++) {
    const t = i / 18;
    const yy = y - h * (0.25 + t * 0.72);
    const len = h * 0.22 * (1 - t * 0.8) * (0.7 + rand() * 0.6);
    const dir = i % 2 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(x, yy);
    ctx.quadraticCurveTo(x + dir * len * 0.6, yy - len * 0.1, x + dir * len, yy + len * 0.35);
    ctx.stroke();
  }
}

interface Lantern {
  x: number;
  y: number;
  r: number;
}

function hut(ctx: Ctx, x: number, y: number, h: number, rand: () => number, lanterns: Lantern[]) {
  const w = h * (1.1 + rand() * 0.5);
  const wallH = h * 0.45;
  ctx.fillRect(x - w / 2, y - wallH, w, wallH);
  // Thatched roof with a gentle curve.
  ctx.beginPath();
  ctx.moveTo(x - w * 0.62, y - wallH + h * 0.04);
  ctx.quadraticCurveTo(x - w * 0.2, y - h * 0.95, x, y - h);
  ctx.quadraticCurveTo(x + w * 0.2, y - h * 0.95, x + w * 0.62, y - wallH + h * 0.04);
  ctx.closePath();
  ctx.fill();
  if (rand() < 0.65) lanterns.push({ x: x + (rand() - 0.5) * w * 0.4, y: y - wallH * 0.45, r: h * 0.06 });
}

export class TreeLayer implements Layer {
  private tile: AnyCanvas | null = null;
  private tileW = 0;
  private h = 0;
  private lanterns: Lantern[] = [];
  private lampColor: RGB = hex('#ffb85c');
  constructor(private o: TreeOptions) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    const { w, h, palette: p, scale: s } = env;
    const o = this.o;
    this.h = h;
    this.tileW = Math.ceil(w * (o.tileMul ?? 1.5));
    const W = this.tileW;
    const { canvas, ctx } = makeSurface(W, h, s);
    const rand = mulberry32(o.seed);
    const col = depthColor(p, o.depth, o.color);
    ctx.fillStyle = rgba(col);
    ctx.strokeStyle = rgba(col);
    ctx.lineCap = 'round';
    const baseY = o.base * h;
    const th = o.height * h;
    if (o.ground !== false) ctx.fillRect(0, baseY - 1, W, h - baseY + 1);

    this.lanterns = [];
    const count = Math.round((W / 100) * o.density);
    const items: { x: number; y: number; h: number; kind: TreeKind; seed: number }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({
        x: rand() * W,
        y: baseY + (rand() - 0.3) * (o.jitter ?? 0.01) * h,
        h: th * (0.55 + rand() * 0.6),
        kind: pick(rand, o.kinds),
        seed: Math.floor(rand() * 1e9),
      });
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) {
      for (const dx of [-W, 0, W]) {
        const x = it.x + dx;
        if (x < -it.h || x > W + it.h) continue;
        const r = mulberry32(it.seed);
        switch (it.kind) {
          case 'pine':
            pine(ctx, x, it.y, it.h, r);
            break;
          case 'round':
            round(ctx, x, it.y, it.h, r);
            break;
          case 'shade':
            shade(ctx, x, it.y, it.h, r);
            break;
          case 'palm':
            palm(ctx, x, it.y, it.h, r);
            break;
          case 'datepalm':
            datepalm(ctx, x, it.y, it.h, r);
            break;
          case 'banana':
            banana(ctx, x, it.y, it.h, r);
            break;
          case 'bamboo':
            bamboo(ctx, x, it.y, it.h, r);
            break;
          case 'bush':
            bush(ctx, x, it.y, it.h, r);
            break;
          case 'jhau':
            jhau(ctx, x, it.y, it.h, r);
            break;
          case 'hut': {
            const before = this.lanterns.length;
            hut(ctx, x, it.y, it.h * 0.5, r, this.lanterns);
            // Keep only lanterns from the primary copy so glows don't double.
            if (dx !== 0) this.lanterns.length = before;
            break;
          }
          case 'pole':
            break;
        }
      }
    }

    if (o.snow) {
      ctx.globalCompositeOperation = 'source-atop';
      const sg = ctx.createLinearGradient(0, baseY - th * 1.2, 0, baseY);
      const snowCol = mix(hex('#eef2f5'), p.haze, 0.3 + o.depth * 0.4);
      sg.addColorStop(0, rgba(snowCol, 0.0));
      sg.addColorStop(0.5, rgba(snowCol, 0.35 * (0.4 + p.light)));
      sg.addColorStop(1, rgba(snowCol, 0.6 * (0.4 + p.light)));
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, W, h);
      ctx.globalCompositeOperation = 'source-over';
    }

    if (o.poles) {
      // Utility poles with sagging wires; spacing divides the tile so wires wrap.
      const n = Math.max(1, Math.round(W / o.poles));
      const gap = W / n;
      const ph = th * 1.4;
      ctx.lineWidth = Math.max(1.5, ph * 0.02);
      for (let i = 0; i <= n; i++) {
        const x = i * gap;
        ctx.fillRect(x - ph * 0.012, baseY - ph, ph * 0.024, ph);
        ctx.fillRect(x - ph * 0.12, baseY - ph * 0.95, ph * 0.24, ph * 0.02);
      }
      ctx.lineWidth = 0.8;
      for (const yOff of [0.93, 0.95, 0.85]) {
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const x0 = i * gap;
          const yy = baseY - ph * yOff;
          ctx.moveTo(x0, yy);
          ctx.quadraticCurveTo(x0 + gap / 2, yy + ph * 0.12, x0 + gap, yy);
        }
        ctx.stroke();
      }
    }
    this.tile = canvas;
    this.lampColor = mix(hex('#ffb85c'), hex('#ffd9a0'), 0.3);
  }

  draw(ctx: Canvas2D, f: FrameState) {
    if (!this.tile) return;
    const off = scrollOffset(f, this.tileW, this.o.scroll ?? 0);
    drawTiled(ctx, this.tile, this.tileW, this.h, 0, off, f.w);
    const lamps = f.palette.lamps;
    if (lamps > 0.05 && this.lanterns.length) {
      const k = 0.85 + f.flicker * 0.15;
      ctx.globalCompositeOperation = 'lighter';
      for (const l of this.lanterns) {
        let x = l.x - off;
        while (x < -50) x += this.tileW;
        for (; x < f.w + 50; x += this.tileW) {
          radialGlow(ctx, x, l.y, l.r * 7, this.lampColor, 0.35 * lamps * k);
          radialGlow(ctx, x, l.y, l.r * 1.6, hex('#fff0c8'), 0.8 * lamps * k);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  dispose() {
    releaseSurface(this.tile);
    this.tile = null;
  }
}
