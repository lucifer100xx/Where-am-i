import { useMemo } from 'react';
import { SCENES, getBuiltInScene } from './scenes';
import type { SceneDefinition } from './types';
import { useCustomScenes } from '@/store/custom';

/** Built-in scenes followed by the user's own. */
export function useAllScenes(): SceneDefinition[] {
  const custom = useCustomScenes((s) => s.scenes);
  return useMemo(() => [...SCENES, ...custom], [custom]);
}

export function getScene(id: string | null | undefined): SceneDefinition | undefined {
  if (!id) return undefined;
  return getBuiltInScene(id) ?? useCustomScenes.getState().scenes.find((s) => s.id === id);
}

export function useScene(id: string | null | undefined): SceneDefinition | undefined {
  const custom = useCustomScenes((s) => s.scenes);
  return useMemo(() => (id ? getBuiltInScene(id) ?? custom.find((s) => s.id === id) : undefined), [id, custom]);
}

export function sceneMixDefaults(scene: SceneDefinition): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(scene.audio.defaults)) if (typeof v === 'number') out[k] = v;
  return out;
}

/** Every track id a scene exposes in its mixer: built-ins plus imported layers. */
export function sceneTrackIds(scene: SceneDefinition): string[] {
  return [...scene.audio.tracks, ...(scene.audio.custom ?? []).map((c) => c.id)];
}
