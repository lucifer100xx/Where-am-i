import { hex } from '@/lib/color';
import type { RecipeId, TimeOfDay } from '@/data/types';
import { BASE_PALETTES, overcast, palette, type PaletteOverride } from './palettes';
import type { Layer, Palette } from './types';
import { SkyLayer } from './layers/sky';
import { FieldLayer, RidgeLayer } from './layers/terrain';
import { TreeLayer } from './layers/trees';
import { WaterLayer } from './layers/water';
import { BokehLayer, CityLayer } from './layers/city';
import { BoatLayer, FireLayer, MistBandLayer, ParticleLayer, PlanetLayer, RoadLayer, UnderwaterLayer } from './layers/features';
import { FrameLayer } from './layers/frame';

export interface RecipeContext {
  time: TimeOfDay;
  scenery?: string;
  seed: number;
}

export interface Recipe {
  palette(time: TimeOfDay): Palette;
  /** The view outside. Skipped when a video loop is playing instead. */
  background(c: RecipeContext): Layer[];
  /** Window frame and interior. Always drawn live, over video or render. */
  foreground(c: RecipeContext): Layer[];
}

const overcastAll = (amount: number) => (t: TimeOfDay) => palette(t, { [t]: overcast(BASE_PALETTES[t], amount) });

const plain = (t: TimeOfDay) => palette(t);

const TRAFFIC = [hex('#fff3d6'), hex('#ff4a3a'), hex('#ffb35c')];

export const RECIPES: Record<RecipeId, Recipe> = {
  'rainy-train': {
    palette: overcastAll(0.6),
    background: ({ scenery = 'hills', seed }) => {
      const layers: Layer[] = [new SkyLayer({ horizon: 0.62, clouds: 0.6, drift: 3, seed })];
      if (scenery === 'mountains') {
        layers.push(
          new RidgeLayer({ kind: 'mountain', base: 0.5, amp: 0.32, depth: 0.75, seed: seed + 1, scroll: 6, snow: 0.25 }),
          new RidgeLayer({ kind: 'hill', base: 0.64, amp: 0.14, depth: 0.5, seed: seed + 2, scroll: 30 }),
        );
      } else if (scenery === 'lake') {
        layers.push(
          new RidgeLayer({ kind: 'mountain', base: 0.52, amp: 0.2, depth: 0.7, seed: seed + 3, scroll: 6 }),
          new WaterLayer({ kind: 'lake', top: 0.6, bottom: 0.82, seed: seed + 4, flow: 40 }),
        );
      } else {
        layers.push(
          new RidgeLayer({ kind: 'hill', base: 0.55, amp: 0.18, depth: 0.7, seed: seed + 5, scroll: 10 }),
          new RidgeLayer({ kind: 'hill', base: 0.65, amp: 0.1, depth: 0.45, seed: seed + 6, scroll: 30 }),
        );
      }
      layers.push(
        new TreeLayer({ kinds: ['pine', 'round'], base: 0.8, height: 0.14, density: 3, depth: 0.25, seed: seed + 7, scroll: 160 }),
        new TreeLayer({ kinds: [], base: 0.84, height: 0.2, density: 0, depth: 0.12, seed: seed + 8, scroll: 520, poles: 560, ground: true }),
        new TreeLayer({ kinds: ['pine', 'bush'], base: 0.96, height: 0.32, density: 0.9, depth: 0.03, seed: seed + 9, scroll: 900 }),
      );
      return layers;
    },
    foreground: () => [new FrameLayer({ style: 'train', wall: hex('#2a2420'), glow: { x: 0.5, y: 1.05, color: hex('#ffb870'), strength: 0.45 } })],
  },

  'forest-cabin': {
    palette: overcastAll(0.3),
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.55, clouds: 0.4, seed }),
      new RidgeLayer({ kind: 'mountain', base: 0.45, amp: 0.25, depth: 0.8, seed: seed + 1 }),
      new TreeLayer({ kinds: ['pine'], base: 0.62, height: 0.3, density: 2.5, depth: 0.6, seed: seed + 2 }),
      new MistBandLayer({ y: 0.62, height: 0.18, alpha: 0.55, seed: seed + 3 }),
      new TreeLayer({ kinds: ['pine'], base: 0.8, height: 0.45, density: 1.6, depth: 0.35, seed: seed + 4 }),
      new TreeLayer({ kinds: ['pine'], base: 1.02, height: 0.75, density: 0.6, depth: 0.12, seed: seed + 5 }),
    ],
    foreground: () => [
      new FrameLayer({ style: 'cabin', wall: hex('#4a3426'), curtains: true, glow: { x: 0.02, y: 0.95, color: hex('#ff9a4a'), strength: 0.6, flicker: true } }),
    ],
  },

  'midnight-tokyo': {
    palette: overcastAll(0.25),
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.55, clouds: 0.3, drift: 2, seed }),
      new CityLayer({ style: 'generic', base: 0.64, heights: [0.08, 0.26], depth: 0.65, seed: seed + 1, lit: 0.45, widths: [30, 80] }),
      new CityLayer({ style: 'tokyo', base: 0.8, heights: [0.15, 0.45], depth: 0.3, seed: seed + 2, lit: 0.5, neon: 0.35 }),
      new BokehLayer({ y: 0.83, spread: 0.02, count: 26, colors: TRAFFIC, size: [2, 4], speed: 45, twoWay: true, seed: seed + 3 }),
      new CityLayer({ style: 'tokyo', base: 1.0, heights: [0.2, 0.5], depth: 0.08, seed: seed + 4, lit: 0.55, neon: 0.5, widths: [70, 180] }),
    ],
    foreground: () => [new FrameLayer({ style: 'apartment', wall: hex('#18181d'), glow: { x: 0.9, y: 1, color: hex('#8fb6ff'), strength: 0.18 } })],
  },

  'ocean-retreat': {
    palette: plain,
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.5, clouds: 0.35, seed }),
      new RidgeLayer({ kind: 'mountain', base: 0.48, amp: 0.1, depth: 0.7, seed: seed + 1, tileMul: 1 }),
      new WaterLayer({ kind: 'ocean', top: 0.5, bottom: 0.82, seed: seed + 2, flow: 4, waves: 5, wavePeriod: 9, shoreline: 0.84 }),
      new FieldLayer({ kind: 'wetsand', top: 0.82, bottom: 0.9, seed: seed + 3 }),
      new FieldLayer({ kind: 'sand', top: 0.89, bottom: 1, seed: seed + 4 }),
      new TreeLayer({ kinds: ['bush'], base: 1.0, height: 0.12, density: 0.5, depth: 0.15, seed: seed + 5, ground: false }),
      new ParticleLayer({ kind: 'birds', count: 6, area: [0, 0.1, 1, 0.4], seed: seed + 6 }),
    ],
    foreground: () => [],
  },

  'snowy-cottage': {
    palette: plain,
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.55, clouds: 0.3, seed }),
      new RidgeLayer({ kind: 'mountain', base: 0.42, amp: 0.36, depth: 0.75, seed: seed + 1, snow: 0.55, color: hex('#5a6478') }),
      new RidgeLayer({ kind: 'mountain', base: 0.56, amp: 0.2, depth: 0.5, seed: seed + 2, snow: 0.45, color: hex('#3e4656') }),
      new TreeLayer({ kinds: ['pine'], base: 0.7, height: 0.18, density: 2, depth: 0.35, seed: seed + 3, snow: true }),
      new FieldLayer({ kind: 'snow', top: 0.69, bottom: 1, seed: seed + 4 }),
      new TreeLayer({ kinds: ['pine'], base: 0.96, height: 0.45, density: 0.45, depth: 0.12, seed: seed + 5, snow: true, ground: false }),
    ],
    foreground: () => [
      new FrameLayer({ style: 'house', wall: hex('#3a2e28'), curtains: true, glow: { x: 0.98, y: 0.95, color: hex('#ff9d55'), strength: 0.5, flicker: true } }),
    ],
  },

  'midnight-library': {
    palette: overcastAll(0.5),
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.7, clouds: 0.5, seed }),
      new CityLayer({ style: 'generic', base: 0.82, heights: [0.05, 0.16], depth: 0.5, seed: seed + 1, lit: 0.3, widths: [40, 90] }),
      new TreeLayer({ kinds: ['round'], base: 1.0, height: 0.16, density: 1.4, depth: 0.35, seed: seed + 2 }),
    ],
    foreground: () => [new FrameLayer({ style: 'arched', wall: hex('#2a1f19'), glow: { x: 0.18, y: 0.86, color: hex('#ffc070'), strength: 0.55 } })],
  },

  'above-clouds': {
    palette: plain,
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.64, clouds: 0.2, cloudBand: [0.05, 0.3], seed }),
      new RidgeLayer({ kind: 'cloud', base: 0.64, amp: 0.08, depth: 0.3, seed: seed + 1, scroll: 12 }),
      new RidgeLayer({ kind: 'cloud', base: 0.76, amp: 0.1, depth: 0.15, seed: seed + 2, scroll: 26 }),
      new RidgeLayer({ kind: 'cloud', base: 0.9, amp: 0.12, depth: 0.05, seed: seed + 3, scroll: 48 }),
    ],
    foreground: () => [new FrameLayer({ style: 'plane', wall: hex('#b9b2a6') })],
  },

  'space-station': {
    palette: () => ({
      ...BASE_PALETTES.night,
      skyTop: hex('#020308'),
      skyMid: hex('#05060f'),
      skyBottom: hex('#0a0c1a'),
      haze: hex('#0a0c1a'),
      stars: 1,
      lamps: 0.6,
      body: undefined,
    }),
    background: ({ seed }) => [
      new SkyLayer({ horizon: 1, seed, starDensity: 3, body: false, nebula: [hex('#5a2d82'), hex('#1d6a7a'), hex('#3b2a6a')] }),
      new PlanetLayer({ x: 0.68, y: 1.08, r: 0.5, seed: seed + 1 }),
    ],
    foreground: () => [new FrameLayer({ style: 'station', wall: hex('#23272d'), glow: { x: 0.5, y: 1.05, color: hex('#7fd8ff'), strength: 0.2 } })],
  },

  'desert-campfire': {
    palette: (t) =>
      palette(t, {
        night: { stars: 1, skyBottom: hex('#1b1d33'), land: hex('#120f14') },
        dusk: { skyBottom: hex('#e48a5a'), land: hex('#2b1d1d') },
      }),
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.62, seed, starDensity: 2.2 }),
      new RidgeLayer({ kind: 'dune', base: 0.6, amp: 0.12, depth: 0.6, seed: seed + 1, color: hex('#3a2a22') }),
      new RidgeLayer({ kind: 'dune', base: 0.72, amp: 0.12, depth: 0.35, seed: seed + 2, color: hex('#2e211b') }),
      new RidgeLayer({ kind: 'dune', base: 0.86, amp: 0.08, depth: 0.12, seed: seed + 3, color: hex('#241a15') }),
      new FireLayer({ x: 0.5, y: 0.84, size: 0.1 }),
      new ParticleLayer({ kind: 'embers', count: 50, area: [0.44, 0.35, 0.56, 0.8], seed: seed + 4, size: 1.3 }),
    ],
    foreground: () => [],
  },

  'rainy-cafe': {
    palette: overcastAll(0.55),
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.5, clouds: 0.6, seed }),
      new CityLayer({ style: 'generic', base: 0.72, heights: [0.18, 0.55], depth: 0.35, seed: seed + 1, lit: 0.55, neon: 0.25 }),
      new FieldLayer({ kind: 'asphalt', top: 0.72, bottom: 1, seed: seed + 2 }),
      new BokehLayer({ y: 0.78, spread: 0.05, count: 18, colors: TRAFFIC, size: [5, 9], speed: 70, twoWay: true, reflect: true, seed: seed + 3 }),
      new BokehLayer({
        y: 0.45,
        spread: 0.55,
        count: 16,
        colors: [hex('#ffc477'), hex('#ffe0a8'), hex('#ff7a6a'), hex('#9ad1ff')],
        size: [12, 34],
        speed: 0,
        still: true,
        seed: seed + 4,
      }),
    ],
    foreground: () => [new FrameLayer({ style: 'cafe', wall: hex('#241a14'), glow: { x: 0.5, y: 1.15, color: hex('#ffbf7a'), strength: 0.45 } })],
  },

  underwater: {
    palette: (t) =>
      palette(t, {
        day: { skyBottom: hex('#6fd0e0'), land: hex('#06263a'), light: 0.9 },
        dusk: { skyBottom: hex('#3d7a9a'), land: hex('#041a2a'), light: 0.45 },
      }),
    background: ({ seed }) => [
      new UnderwaterLayer({ seed }),
      new ParticleLayer({ kind: 'fish', count: 14, area: [0, 0.2, 1, 0.75], seed: seed + 1 }),
      new RidgeLayer({ kind: 'dune', base: 0.93, amp: 0.08, depth: 0.35, seed: seed + 2, color: hex('#1c2c34') }),
      new ParticleLayer({ kind: 'bubbles', count: 30, area: [0, 0.05, 1, 1], seed: seed + 3 }),
    ],
    foreground: () => [],
  },

  'road-trip': {
    palette: plain,
    background: ({ seed, scenery = 'fields' }) => [
      new SkyLayer({ horizon: 0.55, clouds: 0.4, drift: 6, seed }),
      scenery === 'hills'
        ? new RidgeLayer({ kind: 'mountain', base: 0.5, amp: 0.2, depth: 0.7, seed: seed + 1, scroll: 4 })
        : new RidgeLayer({ kind: 'hill', base: 0.52, amp: 0.08, depth: 0.75, seed: seed + 1, scroll: 4 }),
      new FieldLayer({ kind: 'farm', top: 0.55, bottom: 1, seed: seed + 2 }),
      new TreeLayer({ kinds: ['round', 'bush'], base: 0.57, height: 0.06, density: 1.6, depth: 0.5, seed: seed + 3, ground: false, scroll: 14 }),
      new RoadLayer({ horizon: 0.55, seed: seed + 4 }),
    ],
    foreground: () => [new FrameLayer({ style: 'windshield', wall: hex('#18181b') })],
  },

  'bengal-monsoon': {
    palette: overcastAll(0.8),
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.55, clouds: 0.85, drift: 8, seed }),
      new TreeLayer({ kinds: ['round', 'palm', 'bamboo'], base: 0.6, height: 0.13, density: 2.5, depth: 0.6, seed: seed + 1 }),
      new WaterLayer({ kind: 'pond', top: 0.63, bottom: 0.8, seed: seed + 2, flow: 2 }),
      new TreeLayer({ kinds: ['palm'], base: 0.66, height: 0.34, density: 0.22, depth: 0.32, seed: seed + 3, ground: false }),
      new FieldLayer({ kind: 'grass', top: 0.79, bottom: 1, seed: seed + 4 }),
      new TreeLayer({ kinds: ['banana'], base: 0.9, height: 0.32, density: 0.35, depth: 0.12, seed: seed + 5, ground: false }),
    ],
    foreground: () => [new FrameLayer({ style: 'veranda' })],
  },

  'village-train': {
    palette: plain,
    background: ({ seed, scenery = 'paddy' }) => [
      new SkyLayer({ horizon: 0.56, clouds: 0.45, drift: 5, seed }),
      new TreeLayer({ kinds: ['round', 'palm', 'bamboo', 'hut'], base: 0.57, height: 0.1, density: 2.5, depth: 0.6, seed: seed + 1, scroll: 12, ground: false }),
      new FieldLayer({ kind: 'paddy', top: 0.565, bottom: 1, seed: seed + 2, scroll: 70 }),
      scenery === 'village'
        ? new TreeLayer({ kinds: ['hut', 'banana', 'palm', 'round'], base: 0.7, height: 0.16, density: 1.2, depth: 0.3, seed: seed + 3, scroll: 150, ground: false })
        : new TreeLayer({ kinds: ['palm', 'datepalm'], base: 0.68, height: 0.2, density: 0.2, depth: 0.35, seed: seed + 3, scroll: 140, ground: false }),
      new TreeLayer({ kinds: [], base: 0.86, height: 0.2, density: 0, depth: 0.15, seed: seed + 4, scroll: 600, poles: 600, ground: false }),
      new TreeLayer({ kinds: ['bush'], base: 1.0, height: 0.1, density: 3, depth: 0.08, seed: seed + 5, scroll: 800 }),
    ],
    foreground: () => [new FrameLayer({ style: 'train', wall: hex('#334033') })],
  },

  'padma-river': {
    palette: plain,
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.56, clouds: 0.35, seed }),
      new TreeLayer({ kinds: ['round', 'palm'], base: 0.56, height: 0.025, density: 4, depth: 0.55, seed: seed + 1, scroll: 3, ground: false }),
      new WaterLayer({ kind: 'river', top: 0.555, bottom: 1, seed: seed + 2, flow: 25 }),
      new BoatLayer({ y: [0.58, 0.7], count: 5, style: 'sail', drift: 6, seed: seed + 3, depth: 0.45 }),
      new ParticleLayer({ kind: 'birds', count: 5, area: [0, 0.15, 1, 0.45], seed: seed + 4 }),
    ],
    foreground: () => [new FrameLayer({ style: 'bow' })],
  },

  sreemangal: {
    palette: (t) => palette(t, { dawn: { haze: hex('#c9cbbd'), skyBottom: hex('#e8d7b8') } }),
    background: ({ seed }) => {
      const tea = hex('#2f6a34');
      const rows = { color: hex('#173a1c'), spacing: 12, width: 3, alpha: 0.55 };
      return [
        new SkyLayer({ horizon: 0.5, clouds: 0.3, seed }),
        new RidgeLayer({ kind: 'hill', base: 0.45, amp: 0.15, depth: 0.8, seed: seed + 1 }),
        new RidgeLayer({ kind: 'hill', base: 0.56, amp: 0.16, depth: 0.55, seed: seed + 2, color: tea, stripes: { ...rows, spacing: 7, width: 2 } }),
        new MistBandLayer({ y: 0.58, height: 0.16, alpha: 0.6, seed: seed + 3 }),
        new RidgeLayer({ kind: 'hill', base: 0.74, amp: 0.2, depth: 0.25, seed: seed + 4, color: tea, stripes: rows }),
        new TreeLayer({ kinds: ['shade'], base: 0.76, height: 0.3, density: 0.5, depth: 0.28, seed: seed + 5, ground: false }),
        new RidgeLayer({ kind: 'hill', base: 0.96, amp: 0.14, depth: 0.05, seed: seed + 6, color: tea, stripes: { ...rows, spacing: 18, width: 5 } }),
      ];
    },
    foreground: () => [],
  },

  'coxs-bazar': {
    palette: (t) => palette(t, { dusk: { skyBottom: hex('#ff9a55'), skyMid: hex('#c25d5a'), body: { kind: 'sun', x: 0.5, y: 0.96, r: 34, color: hex('#ffb066'), glow: 0.9 } } }),
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.55, clouds: 0.4, cloudBand: [0.1, 0.45], seed }),
      new WaterLayer({ kind: 'ocean', top: 0.55, bottom: 0.79, seed: seed + 1, flow: 3, waves: 6, wavePeriod: 8, shoreline: 0.81 }),
      new FieldLayer({ kind: 'wetsand', top: 0.79, bottom: 0.89, seed: seed + 2 }),
      new FieldLayer({ kind: 'sand', top: 0.88, bottom: 1, seed: seed + 3 }),
      new BoatLayer({ y: [0.84, 0.95], count: 3, style: 'fishing', drift: 0, seed: seed + 4, depth: 0.15, size: 2.2 }),
      new ParticleLayer({ kind: 'birds', count: 7, area: [0, 0.1, 1, 0.4], seed: seed + 5 }),
    ],
    foreground: () => [],
  },

  'winter-morning': {
    palette: (t) =>
      palette(t, {
        dawn: { skyTop: hex('#8d98a6'), skyMid: hex('#c9c3b8'), skyBottom: hex('#ece0c8'), haze: hex('#d9d4c8'), body: { kind: 'sun', x: 0.35, y: 0.82, r: 24, color: hex('#fff1d6'), glow: 0.4 } },
        day: { haze: hex('#d8dcd6'), skyBottom: hex('#e6e8e0') },
      }),
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.6, clouds: 0.1, seed }),
      new TreeLayer({ kinds: ['round', 'datepalm'], base: 0.6, height: 0.08, density: 2, depth: 0.85, seed: seed + 1 }),
      new FieldLayer({ kind: 'mustard', top: 0.6, bottom: 1, seed: seed + 2 }),
      new TreeLayer({ kinds: ['round'], base: 0.66, height: 0.16, density: 0.4, depth: 0.65, seed: seed + 3, ground: false }),
      new MistBandLayer({ y: 0.63, height: 0.2, alpha: 0.7, seed: seed + 4 }),
      new TreeLayer({ kinds: ['datepalm'], base: 0.74, height: 0.3, density: 0.3, depth: 0.42, seed: seed + 5, ground: false }),
    ],
    foreground: () => [],
  },

  'rural-night': {
    palette: plain,
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.55, clouds: 0.2, seed }),
      new TreeLayer({ kinds: ['round', 'palm', 'bamboo', 'hut', 'hut'], base: 0.61, height: 0.14, density: 2, depth: 0.4, seed: seed + 1 }),
      new WaterLayer({ kind: 'pond', top: 0.64, bottom: 0.82, seed: seed + 2, flow: 1 }),
      new FieldLayer({ kind: 'grass', top: 0.81, bottom: 1, seed: seed + 3 }),
      new ParticleLayer({ kind: 'fireflies', count: 40, area: [0, 0.45, 1, 0.95], seed: seed + 4 }),
      new TreeLayer({ kinds: ['banana'], base: 1.02, height: 0.36, density: 0.3, depth: 0.04, seed: seed + 5, ground: false }),
    ],
    foreground: () => [],
  },

  'dhaka-rain': {
    palette: overcastAll(0.55),
    background: ({ seed }) => [
      new SkyLayer({ horizon: 0.5, clouds: 0.7, seed }),
      new CityLayer({ style: 'dhaka', base: 0.62, heights: [0.1, 0.3], depth: 0.55, seed: seed + 1, lit: 0.5, neon: 0.2, widths: [30, 70] }),
      new CityLayer({ style: 'dhaka', base: 0.76, heights: [0.2, 0.55], depth: 0.2, seed: seed + 2, lit: 0.55, neon: 0.4, widths: [50, 120] }),
      new FieldLayer({ kind: 'asphalt', top: 0.755, bottom: 1, seed: seed + 3 }),
      new BokehLayer({
        y: 0.82,
        spread: 0.08,
        count: 28,
        colors: [hex('#ffe9c2'), hex('#ff4a3a'), hex('#ffb347'), hex('#bfe3ff')],
        size: [4, 9],
        speed: 30,
        twoWay: true,
        reflect: true,
        seed: seed + 4,
      }),
    ],
    foreground: () => [new FrameLayer({ style: 'apartment', wall: hex('#26221f'), grille: true, glow: { x: 0.1, y: 1, color: hex('#ffd59a'), strength: 0.25 } })],
  },
};

export function getRecipe(id: RecipeId): Recipe {
  return RECIPES[id];
}

export type { PaletteOverride };
