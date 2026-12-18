import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { CATEGORIES, CURATED, SCENES, sceneCategories } from './scenes';
import { TRACK_IDS, WEATHER_KINDS } from './types';
import { RECIPES } from '@/engine/visual/recipes';

const pub = join(process.cwd(), 'public');

describe('scene manifest', () => {
  it('has 12 classic and 8 Explore Bengal scenes with unique ids', () => {
    expect(SCENES.filter((s) => s.collection === 'classic')).toHaveLength(12);
    expect(SCENES.filter((s) => s.collection === 'bengal')).toHaveLength(8);
    expect(new Set(SCENES.map((s) => s.id)).size).toBe(SCENES.length);
  });

  for (const s of SCENES) {
    it(`${s.id} is complete and only declares what it can do`, () => {
      expect(s.title.length).toBeGreaterThan(2);
      expect(s.description.length).toBeGreaterThan(20);
      expect(s.visual.kind).toBe('procedural');
      if (s.visual.kind === 'procedural') expect(RECIPES[s.visual.recipe]).toBeDefined();
      expect(s.audio.tracks.length).toBeGreaterThan(0);
      for (const t of s.audio.tracks) expect(TRACK_IDS).toContain(t);
      for (const k of Object.keys(s.audio.defaults)) expect(s.audio.tracks).toContain(k);
      expect(s.time.supported).toContain(s.time.default);
      for (const k of Object.keys(s.weather.defaults)) expect(s.weather.supported).toContain(k);
      for (const k of s.weather.supported) expect(WEATHER_KINDS).toContain(k);
      // Lightning never starts on by default.
      expect(s.weather.defaults.lightning ?? 0).toBe(0);
      expect(s.license.visuals).toMatch(/Original/);
      expect(existsSync(join(pub, s.thumbnail))).toBe(true);
      if (s.journey) {
        expect(s.journey.stages[0]?.at).toBe(0);
        const ats = s.journey.stages.map((x) => x.at);
        expect([...ats].sort((a, b) => a - b)).toEqual(ats);
      }
    });
  }

  it('every video file exists with the size and hash the manifest promises', () => {
    const withVideo = SCENES.filter((s) => s.video?.length);
    for (const s of withVideo) {
      for (const v of s.video ?? []) {
        expect(s.time.supported).toContain(v.time);
        for (const src of v.sources) {
          const file = join(pub, src.src);
          expect(existsSync(file), file).toBe(true);
          expect(statSync(file).size).toBe(src.bytes);
          expect(createHash('sha256').update(readFileSync(file)).digest('hex')).toBe(src.sha256);
        }
      }
    }
  });

  it('every category and curated collection has scenes', () => {
    for (const c of CATEGORIES) expect(SCENES.some((s) => sceneCategories(s).includes(c.id)), c.id).toBe(true);
    for (const c of CURATED) for (const id of c.sceneIds) expect(SCENES.some((s) => s.id === id), id).toBe(true);
  });
});
