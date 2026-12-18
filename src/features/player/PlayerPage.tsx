import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  EyeOff,
  Heart,
  Maximize,
  Minimize,
  Pause,
  Play,
  SlidersHorizontal,
  CloudRain,
  Timer,
  Volume2,
  VolumeX,
  Gauge,
  CheckCircle2,
} from 'lucide-react';
import type { AppMode } from '@/data/types';
import { useAllScenes, useScene } from '@/data/registry';
import { usePlayer } from '@/store/player';
import { useLibrary } from '@/store/library';
import { useSettings } from '@/store/settings';
import { useSleep, sleepDimFactor } from '@/store/sleep';
import { useDownloads } from '@/offline/downloads';
import { audioEngine, type EngineSnapshot } from '@/engine/audio/AudioEngine';
import { fullscreenSupported, isTypingTarget, toggleFullscreen, useFullscreen } from '@/lib/platform';
import { cn } from '@/lib/cn';
import { toast } from '@/store/toast';
import { IconButton, Slider } from '@/components/ui';
import { loadSceneById, startPlayback, togglePlayback } from '@/app/playback';
import { DeskOverlay, FocusOverlay, JourneyOverlay, SleepOverlay, currentStage } from '@/features/modes/modes';
import { Stage, type StageSource } from './Stage';
import { AtmospherePanel, QualityPanel, SoundPanel, TimersPanel, type PanelId } from './panels';
import { useStageEnv } from './useStageEnv';
import { useNow } from './useNow';

const MODES: { id: AppMode; label: string }[] = [
  { id: 'escape', label: 'Escape' },
  { id: 'focus', label: 'Focus' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'journey', label: 'Journey' },
  { id: 'desk', label: 'Desk' },
];

function useEngineSnapshot(): EngineSnapshot {
  const [s, set] = useState(audioEngine.snapshot);
  useEffect(() => audioEngine.subscribe(set), []);
  return s;
}

/** Controls fade out after `delay` ms without input; any input brings them back. */
function useIdleVisibility(delay: number, hold: boolean, hardHidden: boolean, root: React.RefObject<HTMLElement | null>) {
  const [visible, setVisible] = useState(true);
  const timer = useRef(0);
  const poke = useCallback(() => {
    if (hardHidden) return;
    setVisible(true);
    window.clearTimeout(timer.current);
    if (!hold) timer.current = window.setTimeout(() => setVisible(false), delay);
  }, [delay, hold, hardHidden]);
  useEffect(() => {
    if (hardHidden) {
      setVisible(false);
      return;
    }
    poke();
    const el = root.current;
    if (!el) return;
    const evs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    evs.forEach((e) => el.addEventListener(e, poke, { passive: true }));
    return () => {
      evs.forEach((e) => el.removeEventListener(e, poke));
      window.clearTimeout(timer.current);
    };
  }, [poke, hardHidden, root]);
  return visible;
}

export function PlayerPage() {
  const { sceneId } = useParams();
  const storedId = usePlayer((s) => s.sceneId);
  const defaultId = useSettings((s) => s.defaultSceneId);
  if (!sceneId) return <Navigate to={`/play/${storedId ?? defaultId}`} replace />;
  return <Player sceneId={sceneId} />;
}

function Player({ sceneId }: { sceneId: string }) {
  const navigate = useNavigate();
  const scene = useScene(sceneId);
  const all = useAllScenes();
  const rootRef = useRef<HTMLDivElement>(null);
  const loaded = usePlayer((s) => s.sceneId === sceneId);

  useEffect(() => {
    if (scene) loadSceneById(scene.id);
  }, [scene]);

  const p = usePlayer();
  const settings = useSettings();
  const { profile, reducedMotion } = useStageEnv();
  const engine = useEngineSnapshot();
  const fav = useLibrary((s) => s.favorites.includes(sceneId));
  const toggleFav = useLibrary((s) => s.toggleFavorite);
  const dl = useDownloads((s) => s.items[sceneId]);
  const isFs = useFullscreen();
  const sleep = useSleep();
  const now = useNow(sleep.endsAt ? 2000 : 60_000);

  const [panel, setPanel] = useState<PanelId | null>(null);
  const [source, setSource] = useState<StageSource | null>(null);
  const [overControls, setOverControls] = useState(false);
  const hardHidden = p.controlsHidden;
  const visible = useIdleVisibility(Math.max(1500, settings.autoHideSec * 1000), panel !== null || overControls, hardHidden, rootRef);

  // Escape mode starts fully immersive.
  useEffect(() => {
    if (p.mode === 'escape') setPanel(null);
  }, [p.mode]);

  // Journey: advance while playing; stages shift time of day and scenery.
  const journeyStage = scene?.journey && p.journey.active ? currentStage(scene.journey.stages, p.journey.elapsed / (p.journey.minutes * 60)) : undefined;
  useEffect(() => {
    if (!p.playing || !p.journey.active) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const t = performance.now();
      usePlayer.getState().tickJourney((t - last) / 1000);
      last = t;
      const j = usePlayer.getState().journey;
      if (j.active && j.elapsed >= j.minutes * 60) {
        usePlayer.getState().stopJourney();
        toast('You have arrived.', 'success');
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [p.playing, p.journey.active]);
  useEffect(() => {
    if (journeyStage?.time && scene?.time.supported.includes(journeyStage.time)) usePlayer.getState().setTime(journeyStage.time);
  }, [journeyStage?.label, journeyStage?.time, scene]);

  const scenery = scene?.journey ? (journeyStage?.scenery ?? scene.journey.stages[0]?.scenery) : undefined;

  // Sleep dimming.
  const sleepDim = sleep.endsAt && sleep.startedAt && sleep.dim ? sleepDimFactor(now, sleep.startedAt, sleep.endsAt) : 1;

  // Router updates render asynchronously, so quick repeated presses step from
  // the scene we last asked for rather than the one still on screen.
  const target = useRef(sceneId);
  useEffect(() => {
    target.current = sceneId;
  }, [sceneId]);
  const go = useCallback(
    (dir: 1 | -1) => {
      const idx = all.findIndex((s) => s.id === target.current);
      const next = all[(idx + dir + all.length) % all.length];
      if (!next) return;
      target.current = next.id;
      navigate(`/play/${next.id}`, { replace: true });
    },
    [all, navigate],
  );

  const onLightning = useCallback((power: number) => {
    // Light arrives first; thunder follows a moment later.
    void audioEngine.strikeThunder(0.6 + Math.random() * 2.2, power);
  }, []);

  const toggleHide = useCallback(() => {
    const next = !usePlayer.getState().controlsHidden;
    usePlayer.getState().setControlsHidden(next);
    setPanel(null);
    if (next) toast('Controls hidden. Press H or tap the screen to bring them back.');
  }, []);

  // Keyboard shortcuts.
  useEffect(() => {
    if (!settings.shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) {
        // Escape still closes the panel you're typing in; other keys are text.
        if (e.key === 'Escape') {
          (e.target as HTMLElement).blur();
          setPanel(null);
        }
        return;
      }
      switch (e.key) {
        case ' ':
        case 'k':
          if (e.target instanceof HTMLButtonElement && e.key === ' ') return; // let buttons activate
          e.preventDefault();
          togglePlayback();
          break;
        case 'f':
        case 'F':
          void toggleFullscreen(rootRef.current);
          break;
        case 'm':
        case 'M':
          usePlayer.getState().toggleMute();
          break;
        case 'h':
        case 'H':
          toggleHide();
          break;
        case 'ArrowLeft':
          if (e.target instanceof HTMLInputElement) return;
          go(-1);
          break;
        case 'ArrowRight':
          if (e.target instanceof HTMLInputElement) return;
          go(1);
          break;
        case 'Escape':
          if (panel) setPanel(null);
          else if (usePlayer.getState().controlsHidden) usePlayer.getState().setControlsHidden(false);
          else if (document.fullscreenElement) void document.exitFullscreen();
          else navigate('/');
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settings.shortcuts, go, toggleHide, panel, navigate]);

  const onStageError = useCallback((m: string) => toast(m, 'error'), []);
  const lightningAllowed = settings.allowLightning;

  const weather = p.weather;
  const brightness = p.brightness * sleepDim;

  if (!scene) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="font-display text-2xl">That scene isn&rsquo;t here</p>
          <p className="mt-2 text-sm text-mute">It may have been a custom scene that was deleted.</p>
          <Link to="/" className="mt-5 inline-flex h-10 items-center rounded-full bg-amber px-5 text-sm font-medium text-amber-ink">
            Back to Explore
          </Link>
        </div>
      </div>
    );
  }

  const fade = cn('transition-opacity duration-500', visible ? 'opacity-100' : 'pointer-events-none opacity-0');
  const modes = MODES.filter((m) => m.id !== 'journey' || scene.journey);
  const needsTap = p.playing && engine.state === 'locked';
  const hasDownload = scene.visual.kind === 'procedural' && !!scene.video?.length;

  return (
    <div
      ref={rootRef}
      className={cn('on-stage fixed inset-0 select-none overflow-hidden bg-black', !visible && 'cursor-none')}
      onPointerDown={(e) => {
        if (hardHidden && e.target === e.currentTarget) usePlayer.getState().setControlsHidden(false);
      }}
      data-testid="player"
      data-audio={engine.state}
      data-controls={visible ? 'shown' : 'hidden'}
      data-source={source?.kind}
    >
      {loaded && (
        <Stage
          scene={scene}
          time={p.time}
          scenery={scenery}
          weather={weather}
          playing={p.playing}
          brightness={brightness}
          warmth={p.warmth}
          quality={p.quality}
          profile={profile}
          reducedMotion={reducedMotion}
          allowLightning={lightningAllowed}
          speed={p.journey.active ? 1 : scene.journey ? 0.6 : 1}
          onLightning={onLightning}
          onSource={setSource}
          onError={onStageError}
        />
      )}

      {/* Click-through layer: tapping the scene toggles controls or reveals hidden ones. */}
      <div
        role="presentation"
        className="absolute inset-0 z-0"
        data-testid="stage-surface"
        onClick={() => {
          if (hardHidden) usePlayer.getState().setControlsHidden(false);
          else if (panel) setPanel(null);
        }}
        onDoubleClick={() => void toggleFullscreen(rootRef.current)}
      />

      {p.mode === 'focus' && <FocusOverlay visible={visible} />}
      {p.mode === 'sleep' && <SleepOverlay visible={visible} />}
      {p.mode === 'journey' && <JourneyOverlay scene={scene} visible={visible} />}
      {p.mode === 'desk' && <DeskOverlay visible={visible} />}

      {/* Paused / tap-to-start */}
      {(!p.playing || needsTap) && !hardHidden && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center">
          <button
            type="button"
            onClick={startPlayback}
            className="pointer-events-auto flex flex-col items-center gap-3"
            aria-label={needsTap ? 'Tap to start sound' : `Play ${scene.title}`}
          >
            <span className="stage-glass grid h-20 w-20 place-items-center rounded-full">
              <Play size={30} fill="currentColor" className="ml-1" />
            </span>
            <span className="text-sm text-dim">{needsTap ? 'Tap to start sound' : engine.state === 'unsupported' ? 'Sound is not supported in this browser' : 'Press play to step inside'}</span>
          </button>
        </div>
      )}

      {/* Top bar */}
      <header
        className={cn('pt-safe absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-black/55 to-transparent px-3 pb-10 md:px-6', fade)}
        onPointerEnter={() => setOverControls(true)}
        onPointerLeave={() => setOverControls(false)}
      >
        <div className="flex items-center gap-2 pt-3">
          <IconButton tone="stage" label="Back to Explore" onClick={() => navigate('/')}>
            <ArrowLeft size={20} />
          </IconButton>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-xl md:text-2xl">{scene.title}</h1>
            <p className="truncate text-[12.5px] text-dim">
              {source?.kind === 'video' ? `Video loop · ${source.quality}${source.offline ? ' · offline' : ''}` : source?.kind === 'live' ? 'Live render' : source?.kind === 'image' ? 'Your image' : source?.kind === 'user-video' ? 'Your video' : ''}
              {journeyStage && p.mode === 'journey' ? ` · ${journeyStage.label}` : ''}
            </p>
          </div>
          <IconButton tone="stage" label={fav ? 'Remove from favorites' : 'Add to favorites'} active={fav} onClick={() => toggleFav(scene.id)} aria-pressed={fav}>
            <Heart size={19} fill={fav ? 'currentColor' : 'none'} />
          </IconButton>
          {hasDownload && (
            <IconButton tone="stage" label={dl?.status === 'complete' ? 'Downloaded for offline' : 'Download for offline'} onClick={() => setPanel('quality')} className="hidden sm:inline-flex">
              {dl?.status === 'complete' ? <CheckCircle2 size={19} /> : <Download size={19} />}
            </IconButton>
          )}
          {fullscreenSupported() && (
            <IconButton tone="stage" label={isFs ? 'Exit fullscreen (F)' : 'Fullscreen (F)'} onClick={() => void toggleFullscreen(rootRef.current)}>
              {isFs ? <Minimize size={19} /> : <Maximize size={19} />}
            </IconButton>
          )}
          <IconButton tone="stage" label="Hide controls (H)" onClick={toggleHide}>
            <EyeOff size={19} />
          </IconButton>
        </div>
        <nav aria-label="Modes" className="scrollbar-none mt-3 flex overflow-x-auto md:justify-center">
          {/* A glass pill keeps the labels legible over a bright sky or sun. */}
          <div className="stage-glass inline-flex shrink-0 gap-0.5 rounded-full p-1">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={p.mode === m.id}
              onClick={() => usePlayer.getState().setMode(m.id)}
              className={cn('h-8 shrink-0 rounded-full px-3.5 text-[13px] transition', p.mode === m.id ? 'bg-[#f3ecdc] font-medium text-[#1a1916]' : 'text-dim hover:bg-white/10 hover:text-[#f3ecdc]')}
            >
              {m.label}
            </button>
          ))}
          </div>
        </nav>
      </header>

      {/* Bottom bar */}
      <footer
        className={cn('pb-safe absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/60 to-transparent px-3 pt-12 md:px-6', fade)}
        onPointerEnter={() => setOverControls(true)}
        onPointerLeave={() => setOverControls(false)}
      >
        <div className="mx-auto flex max-w-5xl items-center gap-1 pb-4 md:gap-2">
          <IconButton tone="stage" label="Previous scene (←)" onClick={() => go(-1)}>
            <ChevronLeft size={22} />
          </IconButton>
          <IconButton tone="stage" size="lg" label={p.playing ? 'Pause (Space)' : 'Play (Space)'} onClick={togglePlayback} className="bg-[#f3ecdc] text-[#1a1916] hover:bg-white">
            {p.playing ? <Pause size={24} fill="currentColor" color="#1a1916" /> : <Play size={24} fill="currentColor" color="#1a1916" className="ml-0.5" />}
          </IconButton>
          <IconButton tone="stage" label="Next scene (→)" onClick={() => go(1)}>
            <ChevronRight size={22} />
          </IconButton>
          <div className="ml-1 hidden items-center gap-1 sm:flex md:ml-3 md:w-56">
            <IconButton tone="stage" size="sm" label={p.muted ? 'Unmute (M)' : 'Mute (M)'} onClick={p.toggleMute} aria-pressed={p.muted}>
              {p.muted || p.master === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </IconButton>
            <Slider label="Master volume" hideLabel value={p.muted ? 0 : p.master} onChange={p.setMaster} className="flex-1" />
          </div>
          <div className="ml-auto flex items-center gap-1">
            <IconButton tone="stage" label="Sound mixer" active={panel === 'sound'} onClick={() => setPanel(panel === 'sound' ? null : 'sound')} aria-expanded={panel === 'sound'} aria-controls="panel-sound">
              <SlidersHorizontal size={19} />
            </IconButton>
            <IconButton tone="stage" label="Weather and light" active={panel === 'atmosphere'} onClick={() => setPanel(panel === 'atmosphere' ? null : 'atmosphere')} aria-expanded={panel === 'atmosphere'} aria-controls="panel-atmosphere">
              <CloudRain size={19} />
            </IconButton>
            <IconButton tone="stage" label="Timers" active={panel === 'timers'} onClick={() => setPanel(panel === 'timers' ? null : 'timers')} aria-expanded={panel === 'timers'} aria-controls="panel-timers">
              <Timer size={19} />
              {sleep.endsAt && <span className="sr-only">(sleep timer running)</span>}
            </IconButton>
            <IconButton tone="stage" label="Quality and offline" active={panel === 'quality'} onClick={() => setPanel(panel === 'quality' ? null : 'quality')} aria-expanded={panel === 'quality'} aria-controls="panel-quality">
              <Gauge size={19} />
            </IconButton>
          </div>
        </div>
      </footer>

      {panel && visible && (
        <div className="contents" onPointerEnter={() => setOverControls(true)} onPointerLeave={() => setOverControls(false)}>
          {panel === 'sound' && <SoundPanel scene={scene} onClose={() => setPanel(null)} />}
          {panel === 'atmosphere' && <AtmospherePanel scene={scene} source={source} reducedMotion={reducedMotion} onClose={() => setPanel(null)} />}
          {panel === 'timers' && (
            <TimersPanel
              onClose={() => setPanel(null)}
              onOpenFocus={() => {
                usePlayer.getState().setMode('focus');
                setPanel(null);
              }}
            />
          )}
          {panel === 'quality' && <QualityPanel scene={scene} source={source} onClose={() => setPanel(null)} />}
        </div>
      )}
      <SleepBadge />
    </div>
  );
}

function SleepBadge() {
  const endsAt = useSleep((s) => s.endsAt);
  const now = useNow(1000);
  const mode = usePlayer((s) => s.mode);
  const text = useMemo(() => {
    if (!endsAt) return null;
    const m = Math.ceil((endsAt - now) / 60000);
    return `Sleep in ${m} min`;
  }, [endsAt, now]);
  if (!text || mode === 'sleep') return null;
  return <div className="stage-glass pointer-events-none absolute right-4 top-28 z-20 rounded-full px-3 py-1 text-[12px] text-dim md:top-32">{text}</div>;
}
