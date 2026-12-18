/**
 * Dev-only entry used by scripts/render-media.mjs to render thumbnails and
 * video loop frames from the procedural engine. Not part of the app build.
 */
import { SCENES } from '@/data/scenes';
import type { TimeOfDay, WeatherState } from '@/data/types';
import { renderStill } from '@/engine/visual/renderer';
import { EMPTY_WEATHER } from '@/engine/visual/weather';
import { hashString } from '@/lib/rng';

declare global {
  interface Window {
    __render: (opts: {
      sceneId: string;
      w: number;
      h: number;
      t: number;
      loopSec: number;
      layers: 'background' | 'all';
      time?: TimeOfDay;
      scenery?: string;
      weather?: boolean;
    }) => string;
    __scenes: () => { id: string; time: TimeOfDay }[];
    __ready: boolean;
  }
}

const canvas = document.getElementById('c') as HTMLCanvasElement;

window.__scenes = () => SCENES.map((s) => ({ id: s.id, time: s.time.default }));

window.__render = (o) => {
  const scene = SCENES.find((s) => s.id === o.sceneId);
  if (!scene || scene.visual.kind !== 'procedural') throw new Error(`Unknown scene ${o.sceneId}`);
  const weather: WeatherState = { ...EMPTY_WEATHER, ...(o.weather ? scene.weather.defaults : {}) };
  weather.lightning = 0;
  renderStill(
    canvas,
    { recipe: scene.visual.recipe, time: o.time ?? scene.time.default, scenery: o.scenery ?? scene.journey?.stages[0]?.scenery, seed: hashString(scene.id) },
    { w: o.w, h: o.h, t: o.t, loopSec: o.loopSec, layers: o.layers, weather },
  );
  return 'ok';
};

window.__ready = true;
