import { useEffect, useRef } from 'react';
import { audioEngine } from '@/engine/audio/AudioEngine';
import { getScene } from '@/data/registry';
import { getBlob } from '@/lib/idb';
import { usePlayer } from '@/store/player';
import { useLibrary } from '@/store/library';
import { useSettings } from '@/store/settings';
import { useSleep } from '@/store/sleep';
import { useFocus } from '@/store/focus';
import { toast } from '@/store/toast';

/** Apply theme and motion preferences to <html>. */
function useThemeSync() {
  const theme = useSettings((s) => s.theme);
  const motion = useSettings((s) => s.motion);
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && !window.matchMedia('(prefers-color-scheme: light)').matches);
      root.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0e0d0c' : '#f3ede1');
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => {
    document.documentElement.dataset.motion = motion === 'reduce' ? 'reduce' : '';
  }, [motion]);
}

/** Mirror the player store into the audio engine. */
function useAudioSync() {
  useEffect(() => {
    let prev = usePlayer.getState();
    audioEngine.setMaster(prev.master);
    audioEngine.setMuted(prev.muted);
    const unsub = usePlayer.subscribe((s) => {
      if (s.levels !== prev.levels) {
        const sceneChanged = s.sceneId !== prev.sceneId;
        audioEngine.applyMix(s.levels, sceneChanged ? 2.5 : 0.4);
      }
      if (s.master !== prev.master) audioEngine.setMaster(s.master);
      if (s.muted !== prev.muted) audioEngine.setMuted(s.muted);
      if (s.playing !== prev.playing) {
        if (s.playing) audioEngine.applyMix(s.levels, 0.01);
        void audioEngine.setPlaying(s.playing);
      }
      prev = s;
    });
    return unsub;
  }, []);

  // Register imported audio layers of the current custom scene.
  const sceneId = usePlayer((s) => s.sceneId);
  useEffect(() => {
    const scene = getScene(sceneId);
    const custom = scene?.audio.custom ?? [];
    let cancelled = false;
    void Promise.all(
      custom.map(async (c) => {
        const b = await getBlob(c.id);
        if (!cancelled && b) audioEngine.registerCustom(c.id, b.blob);
      }),
    ).then(() => {
      if (!cancelled) audioEngine.applyMix(usePlayer.getState().levels, 0.5);
    });
    return () => {
      cancelled = true;
    };
  }, [sceneId]);

  useEffect(
    () =>
      audioEngine.subscribe((snap) => {
        if (snap.error) {
          toast(snap.error, 'error');
          audioEngine.clearError();
        }
      }),
    [],
  );
}

/** Record listening sessions for history and "recently played". */
function useSessionLog() {
  const started = useRef<{ sceneId: string; at: number; mode: string } | null>(null);
  useEffect(() => {
    const flush = () => {
      const s = started.current;
      if (!s) return;
      useLibrary.getState().logSession({
        sceneId: s.sceneId,
        mode: s.mode as never,
        startedAt: s.at,
        seconds: Math.round((Date.now() - s.at) / 1000),
      });
      started.current = null;
    };
    const unsub = usePlayer.subscribe((s, prev) => {
      const changed = s.sceneId !== prev.sceneId || s.mode !== prev.mode || s.playing !== prev.playing;
      if (!changed) return;
      flush();
      if (s.playing && s.sceneId) {
        started.current = { sceneId: s.sceneId, at: Date.now(), mode: s.mode };
        useLibrary.getState().markPlayed(s.sceneId);
      }
    });
    window.addEventListener('pagehide', flush);
    return () => {
      unsub();
      window.removeEventListener('pagehide', flush);
    };
  }, []);
}

/** The sleep timer runs app-wide, so it works from any page. */
function useSleepRunner() {
  useEffect(() => {
    let fading = false;
    const id = window.setInterval(() => {
      const { endsAt, fadeMinutes, stopAtEnd, cancel } = useSleep.getState();
      if (!endsAt) {
        if (fading) {
          audioEngine.cancelSleepFade();
          fading = false;
        }
        return;
      }
      const left = endsAt - Date.now();
      if (!fading && left <= fadeMinutes * 60_000) {
        fading = true;
        audioEngine.sleepFade(Math.max(1, left / 1000));
      }
      if (left <= 0) {
        cancel();
        fading = false;
        if (stopAtEnd) {
          usePlayer.getState().setPlaying(false);
          window.setTimeout(() => audioEngine.cancelSleepFade(), 1200);
        } else {
          audioEngine.cancelSleepFade();
        }
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, []);
}

/** The focus timer also runs app-wide; transitions chime and announce. */
function useFocusRunner() {
  useEffect(() => {
    const id = window.setInterval(() => {
      const finished = useFocus.getState().tick();
      if (!finished) return;
      if (useFocus.getState().config.chime) audioEngine.chime();
      const next = useFocus.getState().timer.phase;
      toast(finished === 'work' ? `Focus session done. Time for a ${next === 'long' ? 'long ' : ''}break.` : 'Break over. Ready when you are.', 'success');
    }, 500);
    return () => window.clearInterval(id);
  }, []);
}

/** Keep the screen on while playing (if allowed) and expose OS media controls. */
function usePlatformIntegration() {
  const playing = usePlayer((s) => s.playing);
  const sceneId = usePlayer((s) => s.sceneId);
  const keepAwake = useSettings((s) => s.keepAwake);
  useEffect(() => {
    if (!playing || !keepAwake || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let released = false;
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        /* denied or unsupported: fine */
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible' && !released) void acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release();
    };
  }, [playing, keepAwake]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const scene = getScene(sceneId);
    if (!scene) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: scene.title, artist: 'WindowEscape', album: 'Ambient environment' });
    navigator.mediaSession.setActionHandler('play', () => usePlayer.getState().setPlaying(true));
    navigator.mediaSession.setActionHandler('pause', () => usePlayer.getState().setPlaying(false));
  }, [sceneId]);
  useEffect(() => {
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }, [playing]);
}

export function useAppRuntime() {
  useThemeSync();
  useAudioSync();
  useSessionLog();
  useSleepRunner();
  useFocusRunner();
  usePlatformIntegration();
}
