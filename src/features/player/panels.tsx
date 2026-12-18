import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, Download, Pause, RotateCcw, Trash2, Volume2, VolumeX, X, Play as PlayIcon, Save } from 'lucide-react';
import type { SceneDefinition, TimeOfDay, TrackId, WeatherKind } from '@/data/types';
import { TRACK_IDS } from '@/data/types';
import { TRACK_LABELS } from '@/engine/audio/tracks';
import { sceneMixDefaults, sceneTrackIds } from '@/data/registry';
import { usePlayer } from '@/store/player';
import { useLibrary } from '@/store/library';
import { useSettings } from '@/store/settings';
import { useSleep } from '@/store/sleep';
import { useFocus, remaining } from '@/store/focus';
import { useDownloads, startDownload, pauseDownload, removeDownload, pickSource, canPlay } from '@/offline/downloads';
import { PROFILE_LABELS } from '@/engine/visual/profiles';
import { Button, Segmented, Slider, Toggle } from '@/components/ui';
import { formatBytes, formatClock } from '@/lib/format';
import type { StageSource } from './Stage';
import { videoFor } from './Stage';
import { useNow } from './useNow';

export type PanelId = 'sound' | 'atmosphere' | 'timers' | 'quality';

export function PanelShell({ title, onClose, children, id }: { title: string; onClose: () => void; children: ReactNode; id: string }) {
  return (
    <section
      id={id}
      role="dialog"
      aria-modal="false"
      aria-labelledby={`${id}-title`}
      className="stage-glass stage-sheet animate-in pointer-events-auto fixed inset-x-0 bottom-0 z-40 max-h-[78dvh] overflow-y-auto rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3 md:absolute md:inset-x-auto md:bottom-28 md:right-6 md:w-[400px] md:max-h-[68vh] md:rounded-3xl md:pb-5"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/20 md:hidden" aria-hidden />
      <header className="sticky top-0 z-10 -mx-5 mb-2 flex items-center justify-between px-5 py-2">
        <h2 id={`${id}-title`} className="font-display text-xl">
          {title}
        </h2>
        <button type="button" onClick={onClose} aria-label={`Close ${title}`} className="grid h-9 w-9 place-items-center rounded-full hover:bg-white/10">
          <X size={18} />
        </button>
      </header>
      {children}
    </section>
  );
}

function Group({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="border-t border-line py-4 first:border-t-0 first:pt-1">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[12px] uppercase tracking-[0.14em] text-mute">{title}</h3>
        {aside}
      </div>
      {children}
    </div>
  );
}

// ─── Sound ──────────────────────────────────────────────────────────────────

export function SoundPanel({ scene, onClose }: { scene: SceneDefinition; onClose: () => void }) {
  const levels = usePlayer((s) => s.levels);
  const master = usePlayer((s) => s.master);
  const muted = usePlayer((s) => s.muted);
  const { setLevel, setMaster, toggleMute, setLevels } = usePlayer.getState();
  const presets = useLibrary((s) => s.soundPresets);
  const { addSoundPreset, removeSoundPreset } = useLibrary.getState();
  const [more, setMore] = useState(false);
  const [name, setName] = useState('');
  const own = sceneTrackIds(scene);
  const extra = TRACK_IDS.filter((t) => !own.includes(t));
  const customName = (id: string) => scene.audio.custom?.find((c) => c.id === id)?.name ?? id;
  const label = (id: string) => (TRACK_IDS as readonly string[]).includes(id) ? TRACK_LABELS[id as TrackId] : customName(id);

  return (
    <PanelShell id="panel-sound" title="Sound" onClose={onClose}>
      <Group title="Master">
        <div className="flex items-center gap-2">
          <button type="button" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted} className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-white/10">
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <Slider label="Master volume" hideLabel value={master} onChange={setMaster} className="flex-1" />
        </div>
      </Group>
      <Group
        title="This scene"
        aside={
          <button type="button" className="inline-flex items-center gap-1 text-[12.5px] text-dim hover:text-text" onClick={() => setLevels(sceneMixDefaults(scene))}>
            <RotateCcw size={13} /> Reset
          </button>
        }
      >
        <div className="flex flex-col">
          {own.map((id) => (
            <Slider key={id} label={label(id)} value={levels[id] ?? 0} onChange={(v) => setLevel(id, v)} />
          ))}
        </div>
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="mt-2 text-[13px] text-dim underline-offset-4 hover:text-text hover:underline">
          {more ? 'Fewer sounds' : `Add more sounds (${extra.length})`}
        </button>
        {more && (
          <div className="mt-2 flex flex-col">
            {extra.map((id) => (
              <Slider key={id} label={TRACK_LABELS[id]} value={levels[id] ?? 0} onChange={(v) => setLevel(id, v)} />
            ))}
          </div>
        )}
      </Group>
      <Group title="Saved mixes">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addSoundPreset(name || `${scene.title} mix`, levels);
            setName('');
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name this mix"
            aria-label="Mix name"
            maxLength={60}
            className="h-9 min-w-0 flex-1 rounded-full bg-white/8 px-4 text-sm placeholder:text-mute focus:outline-none focus-visible:ring-2 focus-visible:ring-amber"
            style={{ background: 'rgb(255 255 255 / 0.07)' }}
          />
          <Button type="submit" size="sm" variant="ghost">
            <Save size={14} /> Save
          </Button>
        </form>
        {presets.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1">
            {presets.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-white/5">
                <button type="button" className="min-w-0 flex-1 truncate text-left text-sm" onClick={() => setLevels(p.levels)}>
                  {p.name}
                </button>
                <button type="button" aria-label={`Delete mix ${p.name}`} onClick={() => removeSoundPreset(p.id)} className="text-mute hover:text-ember">
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Group>
    </PanelShell>
  );
}

// ─── Atmosphere ─────────────────────────────────────────────────────────────

const WEATHER_LABELS: Record<WeatherKind, string> = {
  rain: 'Rain',
  snow: 'Snow',
  fog: 'Fog & mist',
  lightning: 'Lightning',
  condensation: 'Window drops',
  dust: 'Floating dust',
};
const TIME_LABELS: Record<TimeOfDay, string> = { dawn: 'Dawn', day: 'Day', dusk: 'Dusk', night: 'Night' };

export function AtmospherePanel({ scene, source, reducedMotion, onClose }: { scene: SceneDefinition; source: StageSource | null; reducedMotion: boolean; onClose: () => void }) {
  const weather = usePlayer((s) => s.weather);
  const time = usePlayer((s) => s.time);
  const brightness = usePlayer((s) => s.brightness);
  const warmth = usePlayer((s) => s.warmth);
  const { setWeather, setTime, setBrightness, setWarmth } = usePlayer.getState();
  const allowLightning = useSettings((s) => s.allowLightning);
  const addScenePreset = useLibrary((s) => s.addScenePreset);
  const [saved, setSaved] = useState(false);
  const supported = scene.weather.supported;
  const hasVideoForOtherTimes = scene.video?.length && scene.time.supported.some((t) => !videoFor(scene, t).length);

  return (
    <PanelShell id="panel-atmosphere" title="Atmosphere" onClose={onClose}>
      {scene.time.supported.length > 1 && (
        <Group title="Time of day">
          <Segmented label="Time of day" value={time} onChange={setTime} options={scene.time.supported.map((t) => ({ value: t, label: TIME_LABELS[t] }))} />
          {hasVideoForOtherTimes ? (
            <p className="mt-2 text-[12.5px] leading-snug text-mute">
              The video loop shows {scene.video!.map((v) => TIME_LABELS[v.time].toLowerCase()).join(', ')}. Other times are drawn live.
            </p>
          ) : null}
        </Group>
      )}
      <Group title="Weather & effects">
        {supported.length === 0 && <p className="text-sm text-mute">This scene has no weather effects.</p>}
        {supported
          .filter((k) => k !== 'lightning')
          .map((k) => (
            <Slider key={k} label={WEATHER_LABELS[k]} value={weather[k]} onChange={(v) => setWeather(k, v)} />
          ))}
        {supported.includes('lightning') && (
          <div className="mt-1">
            <Slider
              label="Lightning"
              value={weather.lightning}
              onChange={(v) => setWeather('lightning', v)}
              disabled={!allowLightning || reducedMotion}
            />
            {(!allowLightning || reducedMotion) && (
              <p className="mt-1 text-[12.5px] leading-snug text-mute">
                {reducedMotion ? 'Off while reduced motion is on.' : 'Lightning flashes are off by default. '}
                {!reducedMotion && (
                  <Link to="/settings#accessibility" className="text-amber underline-offset-4 hover:underline">
                    Allow in Settings
                  </Link>
                )}
              </p>
            )}
          </div>
        )}
        {source?.kind === 'video' && (
          <p className="mt-2 text-[12.5px] leading-snug text-mute">Weather is drawn as a live layer over the video loop.</p>
        )}
      </Group>
      <Group title="Light">
        <Slider label="Brightness" value={brightness} min={0.2} max={1.3} onChange={setBrightness} format={(v) => `${Math.round(v * 100)}%`} />
        <Slider
          label="Colour temperature"
          value={warmth}
          min={-1}
          max={1}
          onChange={setWarmth}
          format={(v) => (Math.abs(v) < 0.05 ? 'Neutral' : v > 0 ? 'Warm' : 'Cool')}
        />
      </Group>
      <Group title="Presets">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            const s = usePlayer.getState();
            addScenePreset({
              name: `${scene.title} · ${TIME_LABELS[s.time]}`,
              sceneId: scene.id,
              levels: s.levels,
              master: s.master,
              weather: s.weather,
              time: s.time,
              brightness: s.brightness,
              warmth: s.warmth,
            });
            setSaved(true);
          }}
        >
          {saved ? <Check size={14} /> : <Save size={14} />} {saved ? 'Saved to Collection' : 'Save this setup as a preset'}
        </Button>
      </Group>
    </PanelShell>
  );
}

// ─── Timers ─────────────────────────────────────────────────────────────────

export function SleepTimerControls({ compact }: { compact?: boolean }) {
  const s = useSleep();
  const now = useNow(1000);
  const active = !!s.endsAt;
  return (
    <div className="flex flex-col gap-3">
      {active ? (
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="font-display text-3xl tabular-nums" aria-live="off">
              {formatClock(s.endsAt! - now)}
            </p>
            <p className="text-[12.5px] text-mute">
              Fading out over the last {s.fadeMinutes} min{s.stopAtEnd ? ', then stopping' : ''}.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={s.cancel}>
            Cancel
          </Button>
        </div>
      ) : (
        <>
          <Segmented
            label="Sleep timer length"
            value={String(s.minutes)}
            onChange={(v) => s.configure({ minutes: Number(v) })}
            options={[15, 30, 45, 60, 90].map((m) => ({ value: String(m), label: `${m}m` }))}
          />
          {!compact && (
            <>
              <Slider label="Fade out" value={s.fadeMinutes} min={1} max={Math.min(20, s.minutes)} step={1} onChange={(v) => s.configure({ fadeMinutes: v })} format={(v) => `${v}m`} />
              <Toggle label="Stop playback at the end" checked={s.stopAtEnd} onChange={(v) => s.configure({ stopAtEnd: v })} />
              <Toggle label="Dim the screen gradually" checked={s.dim} onChange={(v) => s.configure({ dim: v })} />
            </>
          )}
          <Button variant="primary" onClick={s.start}>
            Start sleep timer
          </Button>
        </>
      )}
    </div>
  );
}

export function TimersPanel({ onClose, onOpenFocus }: { onClose: () => void; onOpenFocus: () => void }) {
  const timer = useFocus((s) => s.timer);
  const now = useNow(1000);
  return (
    <PanelShell id="panel-timers" title="Timers" onClose={onClose}>
      <Group title="Sleep timer">
        <SleepTimerControls />
      </Group>
      <Group title="Focus timer">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-display text-2xl tabular-nums">{formatClock(remaining(timer, now))}</p>
            <p className="text-[12.5px] capitalize text-mute">
              {timer.phase === 'work' ? 'Focus' : timer.phase === 'short' ? 'Short break' : 'Long break'} · {timer.status}
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={onOpenFocus}>
            Open Focus mode
          </Button>
        </div>
      </Group>
    </PanelShell>
  );
}

// ─── Quality & offline ─────────────────────────────────────────────────────

export function DownloadControls({ scene }: { scene: SceneDefinition }) {
  const item = useDownloads((s) => s.items[scene.id]);
  const quality = useSettings((s) => s.quality);
  const sources = videoFor(scene, scene.time.default);
  if (scene.visual.kind === 'media') return <p className="text-sm text-mute">Your scene lives on this device already. It works offline.</p>;
  if (!sources.length)
    return <p className="text-sm text-mute">This scene is drawn live on your device and works offline once the app is installed. Nothing to download.</p>;
  const planned = pickSource(sources, quality, '720p');
  const playable = sources.some((s) => canPlay(s.type));
  const st = item?.status ?? 'none';
  const pct = item && item.total ? Math.round((item.received / item.total) * 100) : 0;
  return (
    <div className="flex flex-col gap-3">
      {st === 'complete' && (
        <div className="flex items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2 text-sm text-moss">
            <Check size={16} /> Downloaded and verified{item?.quality ? ` (${item.quality})` : ''}
          </p>
          <Button size="sm" variant="danger" onClick={() => void removeDownload(scene.id)}>
            <Trash2 size={14} /> Remove
          </Button>
        </div>
      )}
      {(st === 'downloading' || st === 'verifying' || st === 'paused') && (
        <div>
          <div className="mb-1.5 flex justify-between text-[12.5px] text-mute">
            <span>{st === 'verifying' ? 'Verifying…' : st === 'paused' ? 'Paused' : 'Downloading…'}</span>
            <span className="tabular-nums">
              {formatBytes(item!.received)} / {formatBytes(item!.total)}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Download progress">
            <div className="h-full rounded-full bg-amber transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-2 flex gap-2">
            {st === 'downloading' && (
              <Button size="sm" variant="ghost" onClick={() => pauseDownload(scene.id)}>
                <Pause size={14} /> Pause
              </Button>
            )}
            {st === 'paused' && (
              <Button size="sm" variant="ghost" onClick={() => void startDownload(scene.id, quality, '720p')}>
                <PlayIcon size={14} /> Resume
              </Button>
            )}
            <Button size="sm" variant="danger" onClick={() => void removeDownload(scene.id)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {(st === 'none' || st === 'error') && (
        <>
          {item?.error && <p className="text-sm text-ember" role="alert">{item.error}</p>}
          <Button variant="primary" disabled={!playable || !planned} onClick={() => void startDownload(scene.id, quality, '720p')}>
            <Download size={16} /> Download for offline{planned ? ` · ${planned.quality}, ${formatBytes(planned.bytes)}` : ''}
          </Button>
          {!playable && <p className="text-[12.5px] text-mute">This browser can&rsquo;t play the available video formats. The live render still works offline.</p>}
        </>
      )}
    </div>
  );
}

export function QualityPanel({ scene, source, onClose }: { scene: SceneDefinition; source: StageSource | null; onClose: () => void }) {
  const quality = usePlayer((s) => s.quality);
  const setQuality = usePlayer((s) => s.setQuality);
  const perf = useSettings((s) => s.performance);
  const setSettings = useSettings((s) => s.set);
  const sources = videoFor(scene, usePlayer.getState().time);
  const qualities = [...new Set(sources.map((s) => s.quality))];
  const sourceText = !source
    ? '—'
    : source.kind === 'video'
      ? `Video loop, ${source.quality}${source.offline ? ' (offline copy)' : ''}`
      : source.kind === 'live'
        ? 'Live render on this device'
        : source.kind === 'image'
          ? 'Your image'
          : 'Your video';
  return (
    <PanelShell id="panel-quality" title="Quality & offline" onClose={onClose}>
      <Group title="Now showing">
        <p className="text-sm">{sourceText}</p>
        {source?.fallbackReason && <p className="mt-1 text-[12.5px] text-amber">{source.fallbackReason}</p>}
      </Group>
      {scene.visual.kind === 'procedural' && sources.length > 0 && (
        <Group title="Playback quality">
          <Segmented
            label="Playback quality"
            value={quality}
            onChange={setQuality}
            options={[{ value: 'auto', label: 'Auto' }, ...qualities.map((q) => ({ value: q, label: q })), { value: 'live', label: 'Live render' }]}
          />
        </Group>
      )}
      <Group title="Performance">
        <Segmented
          label="Performance profile"
          value={perf}
          onChange={(v) => setSettings({ performance: v })}
          options={[
            { value: 'auto', label: 'Auto' },
            { value: 'eco', label: 'Eco' },
            { value: 'balanced', label: 'Balanced' },
            { value: 'cinematic', label: 'Cinematic' },
          ]}
        />
        <p className="mt-2 text-[12.5px] leading-snug text-mute">{perf === 'auto' ? 'Chosen for this device automatically.' : PROFILE_LABELS[perf].hint}</p>
      </Group>
      <Group title="Offline">
        <DownloadControls scene={scene} />
      </Group>
    </PanelShell>
  );
}

