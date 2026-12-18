import { z } from 'zod';
import { CATEGORY_IDS, TIMES_OF_DAY, TRACK_IDS, WEATHER_KINDS } from '@/data/types';
import type { SceneDefinition } from '@/data/types';

/**
 * Import/export formats. Everything is validated with zod before it touches
 * a store: a hand-edited or foreign file must never corrupt local data.
 */

const level = z.number().min(0).max(1);
const weatherShape = Object.fromEntries(WEATHER_KINDS.map((k) => [k, level])) as Record<(typeof WEATHER_KINDS)[number], typeof level>;

export const settingsSchema = z
  .object({
    theme: z.enum(['dark', 'light', 'system']),
    performance: z.enum(['auto', 'eco', 'balanced', 'cinematic']),
    quality: z.enum(['auto', '480p', '720p', '1080p']),
    motion: z.enum(['system', 'reduce', 'full']),
    defaultSceneId: z.string().max(200),
    defaultMaster: level,
    mixOnSwitch: z.enum(['scene', 'keep']),
    autoHideSec: z.number().int().min(0).max(60),
    allowLightning: z.boolean(),
    greetingName: z.string().max(60),
    clock24h: z.boolean(),
    shortcuts: z.boolean(),
    keepAwake: z.boolean(),
  })
  .partial();

const soundPreset = z.object({
  id: z.string().max(100),
  name: z.string().max(80),
  levels: z.record(z.string().max(100), level),
  createdAt: z.number(),
});

const scenePreset = z.object({
  id: z.string().max(100),
  name: z.string().max(80),
  sceneId: z.string().max(200),
  levels: z.record(z.string().max(100), level),
  master: level,
  weather: z.object(weatherShape),
  time: z.enum(TIMES_OF_DAY),
  brightness: z.number().min(0.2).max(1.3),
  warmth: z.number().min(-1).max(1),
  createdAt: z.number(),
});

export const BACKUP_KIND = 'windowescape-preferences';

export const backupSchema = z.object({
  kind: z.literal(BACKUP_KIND),
  version: z.literal(1),
  exportedAt: z.number(),
  settings: settingsSchema,
  library: z.object({
    favorites: z.array(z.string().max(200)).max(500),
    soundPresets: z.array(soundPreset).max(200),
    scenePresets: z.array(scenePreset).max(200),
  }),
});
export type Backup = z.infer<typeof backupSchema>;

/**
 * A custom scene's configuration. Media files are not included (they can be
 * large and stay on this device); on import the user re-attaches them.
 */
export const SCENE_KIND = 'windowescape-scene';

export const sceneConfigSchema = z.object({
  kind: z.literal(SCENE_KIND),
  version: z.literal(1),
  scene: z.object({
    title: z.string().min(1).max(80),
    description: z.string().max(400),
    category: z.enum(CATEGORY_IDS),
    media: z.enum(['image', 'video']),
    fileName: z.string().max(260),
    time: z.enum(TIMES_OF_DAY),
    brightness: z.number().min(0.2).max(1.3),
    warmth: z.number().min(-1).max(1),
    weather: z.object(weatherShape).partial(),
    tracks: z.partialRecord(z.enum(TRACK_IDS), level),
    customAudio: z.array(z.object({ name: z.string().max(260), level })).max(8),
  }),
});
export type SceneConfig = z.infer<typeof sceneConfigSchema>;

export function sceneToConfig(s: SceneDefinition): SceneConfig {
  if (s.visual.kind !== 'media') throw new Error('Only scenes you built can be exported.');
  const tracks: Partial<Record<(typeof TRACK_IDS)[number], number>> = {};
  for (const t of s.audio.tracks) tracks[t] = s.audio.defaults[t] ?? 0;
  return {
    kind: SCENE_KIND,
    version: 1,
    scene: {
      title: s.title,
      description: s.description,
      category: s.category,
      media: s.visual.media,
      fileName: s.visual.fileName,
      time: s.time.default,
      brightness: s.custom?.brightness ?? 1,
      warmth: s.custom?.warmth ?? 0,
      weather: s.weather.defaults,
      tracks: tracks as SceneConfig['scene']['tracks'],
      customAudio: (s.audio.custom ?? []).map((c) => ({ name: c.name, level: s.audio.defaults[c.id] ?? 0.6 })),
    },
  };
}

/** Parse JSON text and validate it. Throws a readable error on failure. */
export function parseJson<T>(text: string, schema: z.ZodType<T>, what: string): T {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(`That file isn't valid JSON, so it can't be a ${what}.`);
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0];
    const where = issue?.path.length ? ` (at ${issue.path.join('.')})` : '';
    throw new Error(`That file isn't a valid ${what}${where}: ${issue?.message ?? 'unknown problem'}.`);
  }
  return r.data;
}

export function downloadJson(data: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'scene';
