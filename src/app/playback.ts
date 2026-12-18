import { audioEngine } from '@/engine/audio/AudioEngine';
import { getScene } from '@/data/registry';
import { usePlayer } from '@/store/player';
import { useSettings } from '@/store/settings';

/** Start playback. Must run inside a user gesture so audio can unlock. */
export function startPlayback() {
  void audioEngine.unlock();
  usePlayer.getState().setPlaying(true);
}

export function pausePlayback() {
  usePlayer.getState().setPlaying(false);
}

export function togglePlayback() {
  if (usePlayer.getState().playing) pausePlayback();
  else startPlayback();
}

/** Switch the player to a scene, honouring the "keep mix" preference. */
export function loadSceneById(id: string): boolean {
  const scene = getScene(id);
  if (!scene) return false;
  const cur = usePlayer.getState();
  if (cur.sceneId === id) return true;
  const { mixOnSwitch, defaultMaster } = useSettings.getState();
  usePlayer.getState().loadScene(scene, { keepMix: mixOnSwitch === 'keep', master: cur.sceneId ? undefined : defaultMaster });
  return true;
}
