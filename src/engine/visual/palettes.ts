import { hex, mix, type RGB } from '@/lib/color';
import type { TimeOfDay } from '@/data/types';
import type { Palette } from './types';

export const BASE_PALETTES: Record<TimeOfDay, Palette> = {
  dawn: {
    time: 'dawn',
    skyTop: hex('#3b4a6b'),
    skyMid: hex('#b58a8f'),
    skyBottom: hex('#f2c39a'),
    haze: hex('#d9b5a2'),
    land: hex('#2a2a35'),
    water: hex('#6d7390'),
    light: 0.55,
    lamps: 0.35,
    stars: 0.1,
    body: { kind: 'sun', x: 0.72, y: 0.9, r: 26, color: hex('#ffd9a8'), glow: 0.6 },
  },
  day: {
    time: 'day',
    skyTop: hex('#5f8fbf'),
    skyMid: hex('#9cc0dc'),
    skyBottom: hex('#dfe8e6'),
    haze: hex('#c9d8dc'),
    land: hex('#33463a'),
    water: hex('#4f7f99'),
    light: 1,
    lamps: 0,
    stars: 0,
    body: { kind: 'sun', x: 0.3, y: 0.2, r: 22, color: hex('#fff6de'), glow: 0.35 },
  },
  dusk: {
    time: 'dusk',
    skyTop: hex('#26284a'),
    skyMid: hex('#8b4d5c'),
    skyBottom: hex('#f0915a'),
    haze: hex('#b36a5e'),
    land: hex('#1d1a26'),
    water: hex('#5a3f55'),
    light: 0.4,
    lamps: 0.7,
    stars: 0.25,
    body: { kind: 'sun', x: 0.62, y: 0.88, r: 30, color: hex('#ffb070'), glow: 0.8 },
  },
  night: {
    time: 'night',
    skyTop: hex('#05070f'),
    skyMid: hex('#0e1426'),
    skyBottom: hex('#1c2338'),
    haze: hex('#1e2436'),
    land: hex('#07090f'),
    water: hex('#0d1424'),
    light: 0.08,
    lamps: 1,
    stars: 1,
    body: { kind: 'moon', x: 0.78, y: 0.22, r: 16, color: hex('#e8e6dc'), glow: 0.35 },
  },
};

export type PaletteOverride = Partial<Omit<Palette, 'time' | 'body'>> & { body?: Palette['body'] | null };

export function palette(time: TimeOfDay, overrides?: Partial<Record<TimeOfDay, PaletteOverride>>): Palette {
  const base = BASE_PALETTES[time];
  const o = overrides?.[time];
  if (!o) return base;
  const body = 'body' in o ? (o.body ?? undefined) : base.body;
  return { ...base, ...o, body };
}

/** Colour for a layer at a given depth: 0 = foreground silhouette, 1 = lost in haze. */
export function depthColor(p: Palette, depth: number, base?: RGB): RGB {
  return mix(base ?? p.land, p.haze, Math.min(1, Math.max(0, depth)) * 0.85);
}

/** An overcast version of a palette (monsoon, rainy city). */
export function overcast(p: Palette, amount = 0.7): PaletteOverride {
  const grey = hex('#7d8790');
  const k = amount;
  return {
    skyTop: mix(p.skyTop, mix(grey, p.skyTop, 0.35), k),
    skyMid: mix(p.skyMid, mix(grey, p.skyMid, 0.25), k),
    skyBottom: mix(p.skyBottom, mix(grey, p.skyBottom, 0.3), k),
    haze: mix(p.haze, grey, k * 0.7),
    stars: p.stars * (1 - k),
    body: p.body && p.body.kind === 'moon' && k < 0.75 ? { ...p.body, glow: p.body.glow * (1 - k) } : null,
  };
}
