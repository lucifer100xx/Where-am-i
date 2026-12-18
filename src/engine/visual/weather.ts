import { hex, mix, rgba } from '@/lib/color';
import { mulberry32 } from '@/lib/rng';
import type { WeatherState } from '@/data/types';
import { makeSurface, radialGlow, releaseSurface } from './canvas';
import type { GlassRect } from './layers/frame';
import type { AnyCanvas, Canvas2D, FrameState, Palette } from './types';

interface Drop {
  x: number;
  y: number;
  z: number;
  v: number;
  len: number;
}
interface Flake {
  x: number;
  y: number;
  z: number;
  v: number;
  r: number;
  ph: number;
}
interface Runner {
  x: number;
  y: number;
  v: number;
  r: number;
  pause: number;
}
interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  ph: number;
}

export const EMPTY_WEATHER: WeatherState = { rain: 0, snow: 0, fog: 0, lightning: 0, condensation: 0, dust: 0 };

/**
 * Live weather overlays: rain, snow, fog, lightning, glass condensation and
 * indoor dust. Stateful and frame-rate independent; drawn over any visual
 * source (video or procedural) and under the window frame.
 */
export class WeatherRenderer {
  private w = 0;
  private h = 0;
  private detail = 1;
  private scale = 1;
  private state: WeatherState = { ...EMPTY_WEATHER };
  private rand = mulberry32(1234);
  private drops: Drop[] = [];
  private flakes: Flake[] = [];
  private runners: Runner[] = [];
  private motes: Mote[] = [];
  private fogTiles: AnyCanvas[] = [];
  private fogX = [0, 0];
  private beads: AnyCanvas | null = null;
  private glass: GlassRect | null = null;
  private flash = 0;
  private flashT = -1;
  private bolt: [number, number][] | null = null;
  private nextStrike = 6;
  private paletteKey = '';
  lightningAllowed = true;
  onStrike?: (power: number) => void;

  resize(w: number, h: number, scale: number, detail: number) {
    this.w = w;
    this.h = h;
    this.scale = scale;
    this.detail = detail;
    this.drops = [];
    this.flakes = [];
    this.motes = [];
    this.runners = [];
    this.releaseTiles();
    this.paletteKey = '';
  }

  setGlass(g: GlassRect | null) {
    this.glass = g;
    releaseSurface(this.beads);
    this.beads = null;
  }

  set(state: WeatherState) {
    this.state = { ...state };
  }

  get rain() {
    return this.state.rain;
  }

  private releaseTiles() {
    this.fogTiles.forEach(releaseSurface);
    this.fogTiles = [];
    releaseSurface(this.beads);
    this.beads = null;
  }

  /** Advance particles. dt in seconds. */
  update(dt: number, f: FrameState) {
    const step = Math.min(dt, 0.1) * Math.max(0.15, f.motion);
    const s = this.state;
    const r = this.rand;
    const area = (this.w * this.h) / (1280 * 720);

    // Rain
    const wantDrops = Math.round(1100 * s.rain * this.detail * Math.min(1.6, area));
    while (this.drops.length < wantDrops) {
      const z = r();
      this.drops.push({ x: r() * this.w * 1.2, y: r() * this.h, z, v: 700 + z * 900, len: 10 + z * 22 });
    }
    if (this.drops.length > wantDrops) this.drops.length = wantDrops;
    const slant = 0.12 + s.rain * 0.12;
    for (const d of this.drops) {
      d.y += d.v * step;
      d.x -= d.v * slant * step;
      if (d.y > this.h + 20) {
        d.y = -d.len - r() * 60;
        d.x = r() * this.w * 1.2;
      }
      if (d.x < -40) d.x += this.w * 1.2;
    }

    // Snow
    const wantFlakes = Math.round(650 * s.snow * this.detail * Math.min(1.6, area));
    while (this.flakes.length < wantFlakes) {
      const z = r();
      this.flakes.push({ x: r() * this.w, y: r() * this.h, z, v: 25 + z * 70, r: 0.8 + z * 2.4, ph: r() * Math.PI * 2 });
    }
    if (this.flakes.length > wantFlakes) this.flakes.length = wantFlakes;
    for (const fl of this.flakes) {
      fl.y += fl.v * step;
      fl.ph += step * (0.6 + fl.z);
      fl.x += Math.sin(fl.ph) * 18 * step * (0.4 + fl.z) - 6 * step;
      if (fl.y > this.h + 5) {
        fl.y = -5;
        fl.x = r() * this.w;
      }
      if (fl.x < -5) fl.x += this.w + 10;
    }

    // Fog drift
    this.fogX[0] = (this.fogX[0]! + 6 * step) % (this.w * 1.5);
    this.fogX[1] = (this.fogX[1]! + 11 * step) % (this.w * 1.5);

    // Condensation runners
    const g = this.glass ?? { x: 0, y: 0, w: this.w, h: this.h, r: 0 };
    const wantRunners = Math.round(10 * s.condensation * (0.5 + this.detail * 0.5));
    while (this.runners.length < wantRunners) {
      this.runners.push({ x: g.x + r() * g.w, y: g.y + r() * g.h * 0.6, v: 0, r: 1.6 + r() * 2.2, pause: r() * 4 });
    }
    if (this.runners.length > wantRunners) this.runners.length = wantRunners;
    for (const ru of this.runners) {
      if (ru.pause > 0) {
        ru.pause -= step;
        continue;
      }
      ru.v = Math.min(140, ru.v + 60 * step);
      ru.y += ru.v * step;
      ru.x += (r() - 0.5) * 6 * step;
      if (r() < 0.6 * step) {
        ru.pause = 0.2 + r() * 1.2;
        ru.v = 0;
      }
      if (ru.y > g.y + g.h) {
        ru.y = g.y + r() * g.h * 0.3;
        ru.x = g.x + r() * g.w;
        ru.pause = 1 + r() * 3;
      }
    }

    // Dust motes
    const wantMotes = Math.round(90 * s.dust * this.detail);
    while (this.motes.length < wantMotes) {
      this.motes.push({ x: r() * this.w, y: r() * this.h, vx: (r() - 0.5) * 6, vy: (r() - 0.5) * 4, r: 0.6 + r() * 1.6, ph: r() * 6 });
    }
    if (this.motes.length > wantMotes) this.motes.length = wantMotes;
    for (const m of this.motes) {
      m.vx += (r() - 0.5) * 8 * step;
      m.vy += ((r() - 0.5) * 6 - 0.4) * step;
      m.vx *= 0.98;
      m.vy *= 0.98;
      m.x = (m.x + m.vx * step + this.w) % this.w;
      m.y = (m.y + m.vy * step + this.h) % this.h;
      m.ph += step;
    }

    // Lightning
    if (this.flashT >= 0) {
      this.flashT += dt;
      const t = this.flashT;
      this.flash = t < 0.06 ? 1 : t < 0.12 ? 0.25 : t < 0.2 ? 0.85 : Math.max(0, 0.85 * Math.exp(-(t - 0.2) * 5));
      if (t > 1.2) {
        this.flashT = -1;
        this.flash = 0;
        this.bolt = null;
      }
    }
    if (s.lightning > 0 && this.lightningAllowed && f.motion > 0.5) {
      this.nextStrike -= dt;
      if (this.nextStrike <= 0) this.strike(s.lightning);
    }
  }

  /** Trigger a lightning strike now. */
  strike(power = 1) {
    const r = this.rand;
    this.flashT = 0;
    this.nextStrike = 8 + (1 - power) * 22 + r() * 14;
    const x0 = this.w * (0.15 + r() * 0.7);
    const pts: [number, number][] = [[x0, 0]];
    let x = x0;
    let y = 0;
    const target = this.h * (0.35 + r() * 0.25);
    while (y < target) {
      y += 12 + r() * 26;
      x += (r() - 0.5) * 40;
      pts.push([x, y]);
    }
    this.bolt = pts;
    this.onStrike?.(power);
  }

  private ensureFog(p: Palette) {
    const key = `${p.time}-${this.w}x${this.h}`;
    if (this.fogTiles.length && this.paletteKey === key) return;
    this.fogTiles.forEach(releaseSurface);
    this.paletteKey = key;
    const tw = Math.ceil(this.w * 1.5);
    const th = Math.ceil(this.h * 0.7);
    const col = mix(p.haze, hex('#ffffff'), 0.2 + p.light * 0.2);
    this.fogTiles = [0, 1].map((k) => {
      const { canvas, ctx } = makeSurface(tw, th, Math.min(0.5, this.scale));
      const rand = mulberry32(77 + k);
      for (let i = 0; i < 22; i++) {
        const x = rand() * tw;
        const y = th * (0.35 + rand() * 0.6);
        const r = th * (0.25 + rand() * 0.4);
        for (const dx of [-tw, 0, tw]) radialGlow(ctx, x + dx, y, r, col, 0.3);
      }
      return canvas;
    });
  }

  private ensureBeads(p: Palette) {
    if (this.beads) return;
    const g = this.glass ?? { x: 0, y: 0, w: this.w, h: this.h, r: 0 };
    const { canvas, ctx } = makeSurface(g.w, g.h, Math.min(this.scale, 1.5));
    const rand = mulberry32(4242);
    const n = Math.round((g.w * g.h) / 260);
    const hi = mix(p.skyBottom, hex('#ffffff'), 0.6);
    for (let i = 0; i < n; i++) {
      const x = rand() * g.w;
      const y = rand() * g.h;
      const r = Math.pow(rand(), 3) * 3.2 + 0.4;
      ctx.fillStyle = rgba(hi, 0.08 + rand() * 0.1);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (r > 1.4) {
        ctx.fillStyle = rgba(hex('#ffffff'), 0.35);
        ctx.fillRect(x - r * 0.35, y - r * 0.45, r * 0.4, r * 0.3);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(x - r * 0.4, y + r * 0.45, r * 0.8, r * 0.25);
      }
    }
    // Misted glass towards the bottom edge.
    const mg = ctx.createLinearGradient(0, g.h * 0.55, 0, g.h);
    mg.addColorStop(0, rgba(hi, 0));
    mg.addColorStop(1, rgba(hi, 0.28));
    ctx.fillStyle = mg;
    ctx.fillRect(0, 0, g.w, g.h);
    this.beads = canvas;
  }

  drawOutside(ctx: Canvas2D, f: FrameState) {
    const s = this.state;
    const p = f.palette;
    if (s.fog > 0.01) {
      this.ensureFog(p);
      const tw = this.w * 1.5;
      const th = this.h * 0.7;
      this.fogTiles.forEach((tile, k) => {
        ctx.globalAlpha = Math.min(1, s.fog * (k ? 0.75 : 0.9));
        const off = this.fogX[k] ?? 0;
        let x = -off;
        const y = this.h - th + (k ? -this.h * 0.12 : 0);
        while (x < this.w) {
          ctx.drawImage(tile, x, y, tw, th);
          x += tw;
        }
      });
      ctx.globalAlpha = s.fog * 0.28;
      ctx.fillStyle = rgba(mix(p.haze, hex('#ffffff'), 0.15));
      ctx.fillRect(0, 0, this.w, this.h);
      ctx.globalAlpha = 1;
    }

    if (this.drops.length) {
      const c = mix(hex('#c9d4e2'), p.skyBottom, 0.3);
      const slant = 0.12 + s.rain * 0.12;
      for (let bucket = 0; bucket < 3; bucket++) {
        ctx.beginPath();
        for (let i = bucket; i < this.drops.length; i += 3) {
          const d = this.drops[i]!;
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.len * slant, d.y - d.len);
        }
        ctx.strokeStyle = rgba(c, (0.12 + bucket * 0.08) * (0.5 + p.light * 0.3 + p.lamps * 0.2));
        ctx.lineWidth = 0.8 + bucket * 0.35;
        ctx.stroke();
      }
    }

    if (this.flakes.length) {
      ctx.fillStyle = rgba(mix(hex('#ffffff'), p.haze, 0.15), 0.85);
      ctx.beginPath();
      for (const fl of this.flakes) {
        ctx.moveTo(fl.x + fl.r, fl.y);
        ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(225,232,255,${this.flash * 0.55})`;
      ctx.fillRect(0, 0, this.w, this.h);
      if (this.bolt && this.flash > 0.5) {
        ctx.strokeStyle = `rgba(245,248,255,${this.flash})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        this.bolt.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
    }
  }

  drawGlass(ctx: Canvas2D, f: FrameState) {
    const s = this.state;
    if (s.condensation < 0.01) return;
    this.ensureBeads(f.palette);
    const g = this.glass ?? { x: 0, y: 0, w: this.w, h: this.h, r: 0 };
    if (this.beads) {
      ctx.globalAlpha = Math.min(1, s.condensation * 1.2);
      ctx.drawImage(this.beads, g.x, g.y, g.w, g.h);
      ctx.globalAlpha = 1;
    }
    // Running drops with short trails.
    const hi = mix(f.palette.skyBottom, hex('#ffffff'), 0.6);
    for (const ru of this.runners) {
      ctx.fillStyle = rgba(hi, 0.35);
      ctx.beginPath();
      ctx.arc(ru.x, ru.y, ru.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(hi, 0.12);
      ctx.fillRect(ru.x - ru.r * 0.35, ru.y - 40, ru.r * 0.7, 40);
    }
  }

  drawInside(ctx: Canvas2D, f: FrameState) {
    const s = this.state;
    if (this.motes.length) {
      const warm = hex('#ffe2b0');
      ctx.globalCompositeOperation = 'lighter';
      for (const m of this.motes) {
        const a = (0.25 + 0.25 * Math.sin(m.ph * 1.3)) * s.dust * (0.4 + f.palette.lamps * 0.6);
        ctx.fillStyle = rgba(warm, a);
        ctx.fillRect(m.x, m.y, m.r, m.r);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(210,220,255,${this.flash * 0.12})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
  }

  dispose() {
    this.releaseTiles();
    this.drops = [];
    this.flakes = [];
  }
}
