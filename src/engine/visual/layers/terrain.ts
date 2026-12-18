import { hex, mix, rgba, scale, type RGB } from '@/lib/color';
import { periodicNoise1D } from '@/lib/noise';
import { mulberry32 } from '@/lib/rng';
import { drawTiled, makeSurface, releaseSurface, scrollOffset } from '../canvas';
import { depthColor } from '../palettes';
import type { AnyCanvas, Canvas2D, FrameState, Layer, PrepareEnv } from '../types';

export interface RidgeOptions {
  /** Average ridge-top height as a fraction of the viewport (0 = top). */
  base: number;
  /** Peak-to-trough amplitude as a fraction of height. */
  amp: number;
  /** 0 = foreground silhouette, 1 = almost lost in haze. */
  depth: number;
  kind: 'mountain' | 'hill' | 'dune' | 'cloud' | 'flat';
  seed: number;
  /** Scroll speed in px/s at journey speed 1. */
  scroll?: number;
  /** Tile width as a multiple of the viewport width. */
  tileMul?: number;
  /** Fill down to this fraction of height. */
  bottom?: number;
  snow?: number;
  /** Override the silhouette colour (before haze). */
  color?: RGB;
  /** Contour stripes, e.g. tea garden rows. */
  stripes?: { color: RGB; spacing: number; width: number; alpha: number };
  cells?: number;
}

/** A scrolling ridgeline: mountains, hills, dunes or a sea of cloud tops. */
export class RidgeLayer implements Layer {
  private tile: AnyCanvas | null = null;
  private tileW = 0;
  private h = 0;
  constructor(private o: RidgeOptions) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    const { w, h, palette: p, scale: s } = env;
    const o = this.o;
    this.h = h;
    this.tileW = Math.ceil(w * (o.tileMul ?? 2));
    const tileW = this.tileW;
    const { canvas, ctx } = makeSurface(tileW, h, s);
    const cells = o.cells ?? (o.kind === 'mountain' ? 7 : o.kind === 'cloud' ? 14 : 4);
    const noise = periodicNoise1D(o.seed, tileW, cells, o.kind === 'mountain' ? 5 : 3, o.kind === 'mountain' ? 0.55 : 0.45);
    const baseY = o.base * h;
    const amp = o.amp * h;
    const bottom = (o.bottom ?? 1) * h;
    const step = 3;
    const ys: number[] = [];
    for (let x = 0; x <= tileW; x += step) {
      let n = noise(x);
      if (o.kind === 'mountain') n = 1 - Math.abs(n) * 2.2; // ridged peaks
      else if (o.kind === 'cloud') n = n + Math.abs(Math.sin(x * 0.045)) * 0.35;
      else if (o.kind === 'flat') n *= 0.15;
      ys.push(baseY - n * amp * 0.5);
    }
    const ridge = new Path2D();
    ridge.moveTo(0, bottom);
    ys.forEach((y, i) => ridge.lineTo(i * step, y));
    ridge.lineTo(tileW, bottom);
    ridge.closePath();

    const top = baseY - amp * 0.6;
    let fill: RGB = depthColor(p, o.depth, o.color);
    if (o.kind === 'cloud') {
      const litCloud = mix(mix(p.skyBottom, hex('#ffffff'), 0.4 + p.light * 0.4), p.haze, 0.15);
      fill = litCloud;
    }
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    if (o.kind === 'cloud') {
      g.addColorStop(0, rgba(fill));
      g.addColorStop(0.35, rgba(mix(fill, p.skyMid, 0.35)));
      g.addColorStop(1, rgba(mix(fill, p.skyTop, 0.5)));
    } else {
      g.addColorStop(0, rgba(mix(fill, p.haze, 0.08)));
      g.addColorStop(0.6, rgba(fill));
      g.addColorStop(1, rgba(mix(fill, p.haze, 0.25 * (1 - o.depth))));
    }
    ctx.fillStyle = g;
    ctx.fill(ridge);

    if (o.kind === 'cloud') {
      // Billowing tops: soft puffs along the ridge.
      const rand = mulberry32(o.seed + 7);
      for (let i = 0; i < ys.length; i += 6) {
        const y = ys[i] ?? baseY;
        const r = 14 + rand() * 42;
        const g2 = ctx.createRadialGradient(i * step, y + r * 0.4, 0, i * step, y + r * 0.4, r);
        g2.addColorStop(0, rgba(mix(fill, hex('#ffffff'), 0.2), 0.9));
        g2.addColorStop(1, rgba(fill, 0));
        ctx.fillStyle = g2;
        ctx.fillRect(i * step - r, y - r * 0.6, r * 2, r * 2);
      }
    }

    if (o.kind === 'dune') {
      // Lit and shaded faces from the slope.
      ctx.save();
      ctx.clip(ridge);
      for (let i = 1; i < ys.length; i++) {
        const slope = (ys[i] ?? 0) - (ys[i - 1] ?? 0);
        const lit = slope < 0;
        ctx.fillStyle = lit ? rgba(mix(fill, p.skyBottom, 0.35), 0.35) : rgba(scale(fill, 0.7), 0.3);
        ctx.fillRect((i - 1) * step, ys[i] ?? 0, step, (bottom - (ys[i] ?? 0)) * 0.35);
      }
      ctx.restore();
    }

    if (o.snow && o.snow > 0) {
      const snowCol = mix(hex('#f4f6f8'), p.haze, 0.25 + o.depth * 0.4);
      const sg = ctx.createLinearGradient(0, top, 0, baseY + amp * 0.2);
      sg.addColorStop(0, rgba(scale(snowCol, 0.4 + p.light * 0.6), 0.95));
      sg.addColorStop(o.snow * 0.9, rgba(scale(snowCol, 0.4 + p.light * 0.6), 0.8));
      sg.addColorStop(Math.min(1, o.snow * 0.9 + 0.08), rgba(snowCol, 0));
      ctx.fillStyle = sg;
      ctx.fill(ridge);
    }

    if (o.stripes) {
      const st = o.stripes;
      ctx.save();
      ctx.clip(ridge);
      ctx.strokeStyle = rgba(mix(st.color, p.haze, o.depth * 0.6), st.alpha);
      ctx.lineWidth = st.width;
      ctx.lineCap = 'round';
      for (let k = 1; k * st.spacing < bottom - top + amp; k++) {
        const dy = k * st.spacing * (1 + k * 0.04);
        ctx.beginPath();
        ys.forEach((y, i) => {
          const wob = Math.sin(i * 0.05 + k) * 2;
          if (i === 0) ctx.moveTo(0, y + dy + wob);
          else ctx.lineTo(i * step, y + dy + wob);
        });
        ctx.stroke();
      }
      ctx.restore();
    }
    this.tile = canvas;
  }

  draw(ctx: Canvas2D, f: FrameState) {
    if (!this.tile) return;
    drawTiled(ctx, this.tile, this.tileW, this.h, 0, scrollOffset(f, this.tileW, this.o.scroll ?? 0), f.w);
  }

  dispose() {
    releaseSurface(this.tile);
    this.tile = null;
  }
}

export interface FieldOptions {
  top: number;
  bottom: number;
  kind: 'paddy' | 'mustard' | 'grass' | 'sand' | 'farm' | 'wetsand' | 'snow' | 'asphalt';
  seed: number;
  scroll?: number;
  tileMul?: number;
}

/** A ground band with texture: paddy fields, mustard, farmland, beach sand. */
export class FieldLayer implements Layer {
  private tile: AnyCanvas | null = null;
  private tileW = 0;
  private y0 = 0;
  private hh = 0;
  constructor(private o: FieldOptions) {}

  prepare(env: PrepareEnv) {
    this.dispose();
    const { w, h, palette: p, scale: s } = env;
    const o = this.o;
    this.y0 = o.top * h;
    this.hh = (o.bottom - o.top) * h;
    this.tileW = Math.ceil(w * (o.tileMul ?? 1.5));
    const { canvas, ctx } = makeSurface(this.tileW, this.hh, s);
    const rand = mulberry32(o.seed);
    const light = 0.25 + p.light * 0.75;
    const tones: Record<FieldOptions['kind'], [RGB, RGB]> = {
      paddy: [hex('#7fa64a'), hex('#3f6b2a')],
      mustard: [hex('#d8b63a'), hex('#7d8a2e')],
      grass: [hex('#6f8f4a'), hex('#34502a')],
      farm: [hex('#9a8a55'), hex('#4d5a33')],
      sand: [hex('#d8c09a'), hex('#a88a64')],
      wetsand: [hex('#b49c7e'), hex('#6e5a48')],
      snow: [hex('#e9eef2'), hex('#b9c6d2')],
      asphalt: [hex('#3a3c40'), hex('#1c1d20')],
    };
    const [far, near] = tones[o.kind];
    const farC = mix(scale(far, light), p.haze, 0.45);
    const nearC = mix(scale(near, light), p.land, 1 - light);
    const g = ctx.createLinearGradient(0, 0, 0, this.hh);
    g.addColorStop(0, rgba(farC));
    g.addColorStop(1, rgba(nearC));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.tileW, this.hh);

    const W = this.tileW;
    if (o.kind === 'paddy' || o.kind === 'mustard' || o.kind === 'farm') {
      // Plots separated by raised bunds, rows denser towards the horizon.
      let y = 2;
      let row = 0;
      while (y < this.hh) {
        const depth = 1 - y / this.hh;
        const rowH = 3 + (1 - depth) * (1 - depth) * 26;
        let x = -rand() * 120;
        while (x < W) {
          const pw = 60 + rand() * 220 * (1.2 - depth * 0.6);
          const variant = rand();
          let c: RGB;
          if (o.kind === 'paddy') {
            c = variant < 0.18 ? mix(p.skyBottom, p.water, 0.4) : mix(far, near, variant * 0.7);
          } else if (o.kind === 'mustard') {
            c = variant < 0.55 ? hex('#e2c23e') : mix(far, near, variant);
          } else c = mix(far, near, variant);
          ctx.fillStyle = rgba(mix(scale(c, light), p.haze, depth * 0.5), 0.75);
          ctx.fillRect(Math.max(0, x), y, Math.min(pw, W - x), rowH);
          x += pw + 1 + (1 - depth) * 2;
        }
        // Bund line.
        ctx.fillStyle = rgba(mix(scale(hex('#4b4a2a'), light), p.haze, depth * 0.6), 0.55);
        ctx.fillRect(0, y + rowH, W, 0.6 + (1 - depth) * 1.6);
        y += rowH + 1 + (1 - depth) * 2;
        row++;
      }
      if (row > 0 && o.kind !== 'farm') {
        // Small tufts in the near rows.
        ctx.strokeStyle = rgba(scale(near, light * 0.8), 0.5);
        ctx.lineWidth = 1;
        for (let i = 0; i < W * 0.6; i++) {
          const yy = this.hh * (0.55 + rand() * 0.45);
          const xx = rand() * W;
          const hh = 2 + ((yy / this.hh) * 8);
          ctx.beginPath();
          ctx.moveTo(xx, yy);
          ctx.lineTo(xx + (rand() - 0.5) * 3, yy - hh);
          ctx.stroke();
        }
      }
    } else {
      // Fine noise texture.
      for (let i = 0; i < W * 1.5; i++) {
        const yy = rand() * this.hh;
        const depth = 1 - yy / this.hh;
        ctx.fillStyle = rgba(rand() < 0.5 ? scale(nearC, 0.85) : mix(farC, hex('#ffffff'), 0.1), 0.18 + (1 - depth) * 0.2);
        ctx.fillRect(rand() * W, yy, 1 + (1 - depth) * 3, 1);
      }
      if (o.kind === 'wetsand' || o.kind === 'asphalt') {
        // Wet sand mirrors the sky.
        const rg = ctx.createLinearGradient(0, 0, 0, this.hh);
        rg.addColorStop(0, rgba(p.skyBottom, 0.45));
        rg.addColorStop(0.6, rgba(p.skyMid, 0.12));
        rg.addColorStop(1, rgba(p.skyMid, 0));
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, W, this.hh);
      }
    }
    this.tile = canvas;
  }

  draw(ctx: Canvas2D, f: FrameState) {
    if (!this.tile) return;
    drawTiled(ctx, this.tile, this.tileW, this.hh, this.y0, scrollOffset(f, this.tileW, this.o.scroll ?? 0), f.w);
  }

  dispose() {
    releaseSurface(this.tile);
    this.tile = null;
  }
}
