import type { CategoryId, RecipeId, SceneDefinition, TrackId, VideoVariant } from './types';
import mediaIndex from './media-index.json';

/**
 * The built-in environment library.
 *
 * Every scene here is genuinely playable: visuals come from the procedural
 * painter (src/engine/visual/recipes) and sound from the in-browser
 * synthesizer (src/engine/audio/dsp). Scenes listed in media-index.json also
 * have original pre-rendered video loops, produced by scripts/render-media.mjs.
 */

const ORIGINAL = {
  visuals: 'Original procedural artwork created for WindowEscape (MIT).',
  audio: 'Synthesized on your device by the WindowEscape sound engine (MIT).',
  attribution: 'WindowEscape contributors',
} as const;

type MediaIndex = Record<string, { thumbnail?: string; video?: VideoVariant[] }>;
const media = mediaIndex as MediaIndex;

type SceneSeed = Omit<SceneDefinition, 'thumbnail' | 'video' | 'license' | 'visual'> & {
  recipe: RecipeId;
};

function scene(seed: SceneSeed): SceneDefinition {
  const { recipe, ...rest } = seed;
  const entry = media[seed.id];
  const def: SceneDefinition = {
    ...rest,
    visual: { kind: 'procedural', recipe },
    thumbnail: entry?.thumbnail ?? `/thumbs/${seed.id}.webp`,
    license: { ...ORIGINAL },
  };
  if (entry?.video?.length) def.video = entry.video;
  return def;
}

const mix = (levels: Partial<Record<TrackId, number>>) => levels;

export const SCENES: SceneDefinition[] = [
  // ── Classic collection ─────────────────────────────────────────────
  scene({
    id: 'rainy-train-journey',
    title: 'Rainy Train Journey',
    category: 'rain',
    collection: 'classic',
    recipe: 'rainy-train',
    description: 'A night carriage, rain on the glass, hills sliding past in the dark.',
    audio: { tracks: ['rain', 'train', 'thunder', 'wind', 'music'], defaults: mix({ rain: 0.55, train: 0.5, wind: 0.15 }) },
    time: { default: 'night', supported: ['dusk', 'night'] },
    weather: { supported: ['rain', 'fog', 'lightning', 'condensation'], defaults: { rain: 0.6, condensation: 0.5 } },
    journey: {
      vehicle: 'train',
      stages: [
        { at: 0, label: 'Leaving the city', time: 'dusk', scenery: 'hills' },
        { at: 0.4, label: 'Through the valley', time: 'night', scenery: 'mountains' },
        { at: 0.8, label: 'Along the lake', time: 'night', scenery: 'lake' },
      ],
    },
    tags: ['rain', 'train', 'night', 'journey', 'sleep'],
  }),
  scene({
    id: 'forest-cabin',
    title: 'Forest Cabin',
    category: 'nature',
    collection: 'classic',
    recipe: 'forest-cabin',
    description: 'Pines in the mist outside, a fire ticking behind you.',
    audio: { tracks: ['fireplace', 'rain', 'forest', 'birds', 'wind', 'music'], defaults: mix({ fireplace: 0.5, rain: 0.3, forest: 0.25 }) },
    time: { default: 'dusk', supported: ['dawn', 'day', 'dusk', 'night'] },
    weather: { supported: ['rain', 'fog', 'snow', 'condensation', 'dust'], defaults: { rain: 0.3, fog: 0.4, dust: 0.3 } },
    tags: ['forest', 'cabin', 'fireplace', 'cozy'],
  }),
  scene({
    id: 'midnight-tokyo',
    title: 'Midnight Tokyo',
    category: 'cities',
    collection: 'classic',
    recipe: 'midnight-tokyo',
    description: 'A high window over neon streets, the city still humming at 2 a.m.',
    audio: { tracks: ['city', 'rain', 'thunder', 'music', 'fan'], defaults: mix({ city: 0.45, rain: 0.35, music: 0.2 }) },
    time: { default: 'night', supported: ['dusk', 'night'] },
    weather: { supported: ['rain', 'fog', 'lightning', 'condensation'], defaults: { rain: 0.4, condensation: 0.3 } },
    tags: ['city', 'neon', 'night', 'rain', 'lofi'],
  }),
  scene({
    id: 'ocean-retreat',
    title: 'Ocean Retreat',
    category: 'ocean',
    collection: 'classic',
    recipe: 'ocean-retreat',
    description: 'Long waves rolling onto an empty beach below the cliffs.',
    audio: { tracks: ['ocean', 'wind', 'birds', 'music'], defaults: mix({ ocean: 0.6, wind: 0.2, birds: 0.1 }) },
    time: { default: 'dusk', supported: ['dawn', 'day', 'dusk', 'night'] },
    weather: { supported: ['fog', 'rain'], defaults: { fog: 0.15 } },
    tags: ['ocean', 'beach', 'waves', 'sunset'],
  }),
  scene({
    id: 'snowy-mountain-cottage',
    title: 'Snowy Mountain Cottage',
    category: 'cozy',
    collection: 'classic',
    recipe: 'snowy-cottage',
    description: 'Snow drifting past the window, peaks fading into white.',
    audio: { tracks: ['fireplace', 'wind', 'music'], defaults: mix({ fireplace: 0.45, wind: 0.35 }) },
    time: { default: 'day', supported: ['dawn', 'day', 'dusk', 'night'] },
    weather: { supported: ['snow', 'fog', 'condensation', 'dust'], defaults: { snow: 0.6, condensation: 0.35, fog: 0.2 } },
    tags: ['snow', 'mountains', 'winter', 'cozy'],
  }),
  scene({
    id: 'midnight-library',
    title: 'Midnight Library',
    category: 'cozy',
    collection: 'classic',
    recipe: 'midnight-library',
    description: 'Tall shelves, a warm lamp, and rain on an arched window.',
    audio: { tracks: ['rain', 'fireplace', 'thunder', 'music'], defaults: mix({ rain: 0.4, fireplace: 0.25, music: 0.2 }) },
    time: { default: 'night', supported: ['dusk', 'night'] },
    weather: { supported: ['rain', 'lightning', 'condensation', 'dust'], defaults: { rain: 0.45, dust: 0.4 } },
    tags: ['library', 'books', 'rain', 'study'],
  }),
  scene({
    id: 'above-the-clouds',
    title: 'Above the Clouds',
    category: 'travel',
    collection: 'classic',
    recipe: 'above-clouds',
    description: 'Cruising altitude. A sea of cloud tops under a quiet sky.',
    audio: { tracks: ['brown', 'white', 'music'], defaults: mix({ brown: 0.45, white: 0.08 }) },
    time: { default: 'day', supported: ['dawn', 'day', 'dusk', 'night'] },
    weather: { supported: ['condensation'], defaults: {} },
    journey: {
      vehicle: 'plane',
      stages: [
        { at: 0, label: 'Climbing out', time: 'dawn' },
        { at: 0.2, label: 'Cruising', time: 'day' },
        { at: 0.75, label: 'Into the evening', time: 'dusk' },
      ],
    },
    tags: ['plane', 'clouds', 'flight', 'journey'],
  }),
  scene({
    id: 'space-station',
    title: 'Space Station',
    category: 'space',
    collection: 'classic',
    recipe: 'space-station',
    description: 'A planet turning slowly beyond the observation deck.',
    audio: { tracks: ['fan', 'brown', 'music'], defaults: mix({ fan: 0.35, brown: 0.2, music: 0.25 }) },
    time: { default: 'night', supported: ['night'] },
    weather: { supported: ['dust'], defaults: { dust: 0.2 } },
    tags: ['space', 'planet', 'stars', 'focus'],
  }),
  scene({
    id: 'desert-campfire',
    title: 'Desert Campfire',
    category: 'nature',
    collection: 'classic',
    recipe: 'desert-campfire',
    description: 'Embers rising into a sky thick with stars, dunes all around.',
    audio: { tracks: ['fireplace', 'wind', 'crickets', 'music'], defaults: mix({ fireplace: 0.55, wind: 0.25, crickets: 0.15 }) },
    time: { default: 'night', supported: ['dusk', 'night'] },
    weather: { supported: ['dust'], defaults: { dust: 0.2 } },
    tags: ['desert', 'fire', 'stars', 'night'],
  }),
  scene({
    id: 'rainy-coffee-shop',
    title: 'Rainy Coffee Shop',
    category: 'rain',
    collection: 'classic',
    recipe: 'rainy-cafe',
    description: 'A corner seat by fogged glass, the street lights smeared by rain.',
    audio: { tracks: ['rain', 'city', 'music', 'thunder'], defaults: mix({ rain: 0.45, city: 0.2, music: 0.3 }) },
    time: { default: 'dusk', supported: ['day', 'dusk', 'night'] },
    weather: { supported: ['rain', 'condensation', 'fog', 'lightning'], defaults: { rain: 0.55, condensation: 0.6 } },
    tags: ['cafe', 'rain', 'city', 'study', 'lofi'],
  }),
  scene({
    id: 'underwater-world',
    title: 'Underwater World',
    category: 'ocean',
    collection: 'classic',
    recipe: 'underwater',
    description: 'Light falling through blue water, kelp swaying, fish drifting by.',
    audio: { tracks: ['brown', 'ocean', 'music'], defaults: mix({ brown: 0.4, ocean: 0.15, music: 0.25 }) },
    time: { default: 'day', supported: ['day', 'dusk'] },
    weather: { supported: ['dust'], defaults: { dust: 0.35 } },
    tags: ['underwater', 'ocean', 'calm'],
  }),
  scene({
    id: 'countryside-road-trip',
    title: 'Countryside Road Trip',
    category: 'travel',
    collection: 'classic',
    recipe: 'road-trip',
    description: 'An empty two-lane road through farmland, nowhere to be.',
    audio: { tracks: ['brown', 'wind', 'rain', 'music'], defaults: mix({ brown: 0.35, wind: 0.25, music: 0.25 }) },
    time: { default: 'dusk', supported: ['dawn', 'day', 'dusk', 'night'] },
    weather: { supported: ['rain', 'fog', 'condensation'], defaults: {} },
    journey: {
      vehicle: 'car',
      stages: [
        { at: 0, label: 'Open farmland', time: 'day', scenery: 'fields' },
        { at: 0.45, label: 'Into the hills', time: 'dusk', scenery: 'hills' },
        { at: 0.85, label: 'Night drive', time: 'night', scenery: 'hills' },
      ],
    },
    tags: ['road', 'car', 'journey', 'countryside'],
  }),

  // ── Explore Bengal ────────────────────────────────────────────────
  scene({
    id: 'bengal-monsoon',
    title: 'Bengal Monsoon',
    category: 'bengal',
    collection: 'bengal',
    recipe: 'bengal-monsoon',
    description: 'Monsoon rain drumming on a tin roof, banana leaves bending by the pond.',
    audio: { tracks: ['rain', 'thunder', 'wind', 'birds'], defaults: mix({ rain: 0.7, wind: 0.2, thunder: 0.15 }) },
    time: { default: 'day', supported: ['day', 'dusk'] },
    weather: { supported: ['rain', 'fog', 'lightning'], defaults: { rain: 0.85, fog: 0.25 } },
    tags: ['bengal', 'monsoon', 'rain', 'village', 'tin roof'],
  }),
  scene({
    id: 'village-train-journey',
    title: 'Village Train Journey',
    category: 'bengal',
    collection: 'bengal',
    recipe: 'village-train',
    description: 'Green paddy fields, palms and village ponds rolling past the open window.',
    audio: { tracks: ['train', 'wind', 'birds', 'music'], defaults: mix({ train: 0.55, wind: 0.3, birds: 0.2 }) },
    time: { default: 'day', supported: ['dawn', 'day', 'dusk'] },
    weather: { supported: ['rain', 'fog'], defaults: {} },
    journey: {
      vehicle: 'train',
      stages: [
        { at: 0, label: 'Paddy fields', time: 'day', scenery: 'paddy' },
        { at: 0.5, label: 'Villages and ponds', time: 'day', scenery: 'village' },
        { at: 0.8, label: 'Evening light', time: 'dusk', scenery: 'paddy' },
      ],
    },
    tags: ['bengal', 'train', 'paddy', 'journey', 'village'],
  }),
  scene({
    id: 'padma-river',
    title: 'Padma River',
    category: 'bengal',
    collection: 'bengal',
    recipe: 'padma-river',
    description: 'A slow boat on a wide river, sails on the horizon, the far bank a thin green line.',
    audio: { tracks: ['ocean', 'wind', 'birds', 'music'], defaults: mix({ ocean: 0.3, wind: 0.3, birds: 0.15 }) },
    time: { default: 'day', supported: ['dawn', 'day', 'dusk'] },
    weather: { supported: ['fog', 'rain'], defaults: { fog: 0.15 } },
    journey: {
      vehicle: 'boat',
      stages: [
        { at: 0, label: 'Morning ghat', time: 'dawn' },
        { at: 0.25, label: 'Open river', time: 'day' },
        { at: 0.8, label: 'Sunset crossing', time: 'dusk' },
      ],
    },
    tags: ['bengal', 'river', 'boat', 'journey'],
  }),
  scene({
    id: 'sreemangal-tea-gardens',
    title: 'Sreemangal',
    category: 'bengal',
    collection: 'bengal',
    recipe: 'sreemangal',
    description: 'Misty tea gardens curving over the hills, shade trees standing guard.',
    audio: { tracks: ['birds', 'forest', 'wind', 'rain'], defaults: mix({ birds: 0.35, forest: 0.3, wind: 0.15 }) },
    time: { default: 'dawn', supported: ['dawn', 'day', 'dusk'] },
    weather: { supported: ['fog', 'rain'], defaults: { fog: 0.45 } },
    tags: ['bengal', 'tea', 'hills', 'mist', 'nature'],
  }),
  scene({
    id: 'coxs-bazar',
    title: "Cox's Bazar",
    category: 'bengal',
    collection: 'bengal',
    recipe: 'coxs-bazar',
    description: 'The long beach at sunset, fishing boats resting on the tide line.',
    audio: { tracks: ['ocean', 'wind', 'birds'], defaults: mix({ ocean: 0.65, wind: 0.25 }) },
    time: { default: 'dusk', supported: ['day', 'dusk', 'night'] },
    weather: { supported: ['fog'], defaults: {} },
    tags: ['bengal', 'beach', 'sunset', 'ocean'],
  }),
  scene({
    id: 'winter-morning',
    title: 'Winter Morning',
    category: 'bengal',
    collection: 'bengal',
    recipe: 'winter-morning',
    description: 'Fog over mustard fields, date palms fading into a pale sun.',
    audio: { tracks: ['birds', 'wind', 'forest'], defaults: mix({ birds: 0.3, wind: 0.15, forest: 0.15 }) },
    time: { default: 'dawn', supported: ['dawn', 'day'] },
    weather: { supported: ['fog', 'dust'], defaults: { fog: 0.7 } },
    tags: ['bengal', 'winter', 'fog', 'mustard', 'morning'],
  }),
  scene({
    id: 'rural-night',
    title: 'Rural Night',
    category: 'bengal',
    collection: 'bengal',
    recipe: 'rural-night',
    description: 'Crickets, fireflies over the pond, a lantern still lit in the next hut.',
    audio: { tracks: ['crickets', 'wind', 'forest'], defaults: mix({ crickets: 0.55, wind: 0.15, forest: 0.15 }) },
    time: { default: 'night', supported: ['dusk', 'night'] },
    weather: { supported: ['fog', 'rain'], defaults: { fog: 0.15 } },
    tags: ['bengal', 'night', 'village', 'crickets', 'sleep'],
  }),
  scene({
    id: 'dhaka-rain',
    title: 'Dhaka Rain',
    category: 'bengal',
    collection: 'bengal',
    recipe: 'dhaka-rain',
    description: 'Evening rain over a busy street, rickshaw lights glinting in the wet.',
    audio: { tracks: ['rain', 'city', 'thunder', 'music'], defaults: mix({ rain: 0.6, city: 0.35 }) },
    time: { default: 'dusk', supported: ['dusk', 'night'] },
    weather: { supported: ['rain', 'lightning', 'condensation', 'fog'], defaults: { rain: 0.7, condensation: 0.4 } },
    tags: ['bengal', 'city', 'rain', 'evening'],
  }),
];

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'rain', label: 'Rain & Storm' },
  { id: 'nature', label: 'Nature' },
  { id: 'travel', label: 'Travel' },
  { id: 'cities', label: 'Cities' },
  { id: 'ocean', label: 'Ocean' },
  { id: 'cozy', label: 'Cozy Rooms' },
  { id: 'space', label: 'Space' },
  { id: 'bengal', label: 'Explore Bengal' },
];

/**
 * A scene's categories: its primary one, plus extras implied by its tags.
 * Rainy Train Journey is both Rain and Travel, for example.
 */
export function sceneCategories(scene: SceneDefinition): CategoryId[] {
  const cats = new Set<CategoryId>([scene.category]);
  if (scene.journey) cats.add('travel');
  if (scene.tags.includes('rain') && scene.category !== 'bengal') cats.add('rain');
  if (scene.tags.includes('ocean') || scene.tags.includes('beach')) cats.add('ocean');
  if (scene.tags.includes('city')) cats.add('cities');
  if (scene.tags.includes('cozy')) cats.add('cozy');
  return [...cats];
}

export interface CuratedCollection {
  id: string;
  title: string;
  blurb: string;
  sceneIds: string[];
}

export const CURATED: CuratedCollection[] = [
  {
    id: 'deep-focus',
    title: 'Deep focus',
    blurb: 'Steady sound, little movement.',
    sceneIds: ['midnight-library', 'space-station', 'rainy-coffee-shop', 'midnight-tokyo'],
  },
  {
    id: 'slow-journeys',
    title: 'Slow journeys',
    blurb: 'Somewhere to be, no hurry getting there.',
    sceneIds: ['rainy-train-journey', 'village-train-journey', 'padma-river', 'countryside-road-trip', 'above-the-clouds'],
  },
  {
    id: 'falling-asleep',
    title: 'Falling asleep',
    blurb: 'Soft, low and dark.',
    sceneIds: ['rural-night', 'rainy-train-journey', 'snowy-mountain-cottage', 'desert-campfire'],
  },
  {
    id: 'monsoon-season',
    title: 'Monsoon season',
    blurb: 'Every kind of rain.',
    sceneIds: ['bengal-monsoon', 'dhaka-rain', 'rainy-coffee-shop', 'forest-cabin'],
  },
];

const byId = new Map(SCENES.map((s) => [s.id, s]));
export function getBuiltInScene(id: string): SceneDefinition | undefined {
  return byId.get(id);
}

export const DEFAULT_SCENE_ID = 'rainy-train-journey';
