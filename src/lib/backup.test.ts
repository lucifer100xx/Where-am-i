import { describe, expect, it } from 'vitest';
import { BACKUP_KIND, backupSchema, parseJson, sceneConfigSchema, sceneToConfig } from './backup';
import type { SceneDefinition } from '@/data/types';

describe('preferences backup', () => {
  const good = {
    kind: BACKUP_KIND,
    version: 1,
    exportedAt: 1,
    settings: { theme: 'light', defaultMaster: 0.4, allowLightning: true },
    library: { favorites: ['forest-cabin'], soundPresets: [], scenePresets: [] },
  };

  it('accepts a valid file', () => {
    expect(parseJson(JSON.stringify(good), backupSchema, 'x').settings.theme).toBe('light');
  });
  it('rejects broken JSON, foreign files and out-of-range values with readable messages', () => {
    expect(() => parseJson('{nope', backupSchema, 'preferences file')).toThrow(/isn't valid JSON/);
    expect(() => parseJson(JSON.stringify({ hello: 1 }), backupSchema, 'preferences file')).toThrow(/isn't a valid preferences file/);
    expect(() => parseJson(JSON.stringify({ ...good, settings: { defaultMaster: 7 } }), backupSchema, 'preferences file')).toThrow(/settings\.defaultMaster/);
  });
});

describe('scene config export', () => {
  const s: SceneDefinition = {
    id: 'custom-1',
    title: 'Balcony',
    category: 'cozy',
    collection: 'custom',
    description: 'My balcony at night',
    thumbnail: 'blob:id:thumb-1',
    visual: { kind: 'media', media: 'video', blobId: 'media-1', fileName: 'balcony.mp4' },
    audio: { tracks: ['rain', 'city'], defaults: { rain: 0.6, city: 0.2, 'audio-1': 0.5 }, custom: [{ id: 'audio-1', name: 'Guitar' }] },
    custom: { createdAt: 1, updatedAt: 2, brightness: 0.9, warmth: 0.3 },
    time: { default: 'night', supported: ['night'] },
    weather: { supported: ['rain'], defaults: { rain: 0.5 } },
    license: { visuals: 'x', audio: 'x', attribution: 'x' },
    tags: ['custom'],
  };

  it('round-trips through the schema without media blobs', () => {
    const cfg = sceneToConfig(s);
    const parsed = parseJson(JSON.stringify(cfg), sceneConfigSchema, 'scene file');
    expect(parsed.scene).toMatchObject({ title: 'Balcony', media: 'video', fileName: 'balcony.mp4', tracks: { rain: 0.6, city: 0.2 }, customAudio: [{ name: 'Guitar', level: 0.5 }] });
    expect(JSON.stringify(cfg)).not.toContain('media-1');
  });

  it('refuses to export built-in scenes', () => {
    expect(() => sceneToConfig({ ...s, visual: { kind: 'procedural', recipe: 'forest-cabin' } })).toThrow();
  });
});
