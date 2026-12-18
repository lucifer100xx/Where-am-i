import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { FileDown, FileUp, ImagePlus, Music, Play, RefreshCw, Trash2, X } from 'lucide-react';
import { CATEGORIES } from '@/data/scenes';
import { TIMES_OF_DAY, TRACK_IDS, WEATHER_KINDS, type CategoryId, type SceneDefinition, type TimeOfDay, type TrackId, type WeatherState } from '@/data/types';
import { TRACK_LABELS } from '@/engine/audio/tracks';
import { useCustomScenes } from '@/store/custom';
import { useSettings } from '@/store/settings';
import { useLibrary } from '@/store/library';
import { EMPTY_WEATHER } from '@/store/player';
import { uid } from '@/store/persist';
import { toast } from '@/store/toast';
import { deleteBlob, getBlob, isQuotaError, putBlob } from '@/lib/idb';
import { downloadJson, parseJson, sceneConfigSchema, sceneToConfig, slug } from '@/lib/backup';
import { formatBytes, formatClock } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, ConfirmButton, Segmented, Slider } from '@/components/ui';
import { useBlobUrl } from '@/components/SceneThumb';
import { Stage } from '@/features/player/Stage';
import { useStageEnv } from '@/features/player/useStageEnv';
import { loadSceneById } from '@/app/playback';
import {
  AUDIO_ACCEPT,
  MAX_AUDIO_BYTES,
  MAX_AUDIO_LAYERS,
  MAX_VISUAL_BYTES,
  MediaError,
  VISUAL_ACCEPT,
  WARN_VISUAL_BYTES,
  captureThumbnail,
  ensureRoom,
  probeAudio,
  probeVisual,
  visualKind,
} from './media';

interface MediaDraft {
  blobId: string;
  kind: 'image' | 'video';
  fileName: string;
  size: number;
  width: number;
  height: number;
  duration: number;
}

interface AudioDraft {
  id: string;
  name: string;
  level: number;
  size: number;
  duration: number;
}

interface Draft {
  id: string;
  title: string;
  description: string;
  category: CategoryId;
  time: TimeOfDay;
  brightness: number;
  warmth: number;
  weather: WeatherState;
  tracks: Record<TrackId, number>;
  audio: AudioDraft[];
  media: MediaDraft | null;
  /** Expected file from an imported config, until the user attaches it. */
  expectedFile: string | null;
  createdAt: number;
}

const zeroTracks = () => Object.fromEntries(TRACK_IDS.map((t) => [t, 0])) as Record<TrackId, number>;

function newDraft(): Draft {
  return {
    id: `custom-${uid()}`,
    title: '',
    description: '',
    category: 'cozy',
    time: 'day',
    brightness: 1,
    warmth: 0,
    weather: { ...EMPTY_WEATHER },
    tracks: { ...zeroTracks(), rain: 0.5 },
    audio: [],
    media: null,
    expectedFile: null,
    createdAt: Date.now(),
  };
}

async function draftFromScene(s: SceneDefinition): Promise<Draft> {
  if (s.visual.kind !== 'media') throw new Error('Built-in scenes can’t be edited here.');
  const tracks = zeroTracks();
  for (const t of TRACK_IDS) tracks[t] = s.audio.defaults[t] ?? 0;
  const blob = await getBlob(s.visual.blobId);
  const audio: AudioDraft[] = await Promise.all(
    (s.audio.custom ?? []).map(async (c) => ({ id: c.id, name: c.name, level: s.audio.defaults[c.id] ?? 0.6, size: (await getBlob(c.id))?.size ?? 0, duration: 0 })),
  );
  return {
    id: s.id,
    title: s.title,
    description: s.description,
    category: s.category,
    time: s.time.default,
    brightness: s.custom?.brightness ?? 1,
    warmth: s.custom?.warmth ?? 0,
    weather: { ...EMPTY_WEATHER, ...s.weather.defaults, lightning: 0 },
    tracks,
    audio,
    media: blob ? { blobId: s.visual.blobId, kind: s.visual.media, fileName: s.visual.fileName, size: blob.size, width: 0, height: 0, duration: 0 } : null,
    expectedFile: blob ? null : s.visual.fileName,
    createdAt: s.custom?.createdAt ?? Date.now(),
  };
}

/** Turn the draft into a scene definition the whole app understands. */
function toScene(d: Draft, thumbnail: string): SceneDefinition | null {
  if (!d.media) return null;
  const tracks = TRACK_IDS.filter((t) => d.tracks[t] > 0);
  const defaults: Record<string, number> = {};
  for (const t of tracks) defaults[t] = d.tracks[t];
  for (const a of d.audio) defaults[a.id] = a.level;
  const weatherDefaults: Partial<WeatherState> = {};
  for (const k of WEATHER_KINDS) if (d.weather[k] > 0 && k !== 'lightning') weatherDefaults[k] = d.weather[k];
  const now = Date.now();
  return {
    id: d.id,
    title: d.title.trim() || 'Untitled scene',
    description: d.description.trim() || `Your ${d.media.kind} with ${tracks.length + d.audio.length || 'no'} sound layer${tracks.length + d.audio.length === 1 ? '' : 's'}.`,
    category: d.category,
    collection: 'custom',
    thumbnail,
    visual: { kind: 'media', media: d.media.kind, blobId: d.media.blobId, fileName: d.media.fileName },
    audio: { tracks, defaults, custom: d.audio.map((a) => ({ id: a.id, name: a.name })) },
    custom: { createdAt: d.createdAt, updatedAt: now, brightness: d.brightness, warmth: d.warmth },
    time: { default: d.time, supported: [d.time] },
    weather: { supported: [...WEATHER_KINDS], defaults: weatherDefaults },
    license: { visuals: 'Your own file', audio: 'Original procedural audio (MIT) and your own files', attribution: 'Imported by you. Stored on this device only.' },
    tags: ['custom'],
  };
}

const TIME_LABEL: Record<TimeOfDay, string> = { dawn: 'Dawn', day: 'Day', dusk: 'Dusk', night: 'Night' };
const EFFECT_LABEL: Record<string, string> = { rain: 'Rain', snow: 'Snow', fog: 'Fog', condensation: 'Glass mist', dust: 'Dust motes' };

function Field({ label, children, htmlFor }: { label: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[13px] text-dim">
        {label}
      </label>
      {children}
    </div>
  );
}

function Panel({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border border-line p-5', className)} aria-label={title}>
      <h2 className="mb-4 font-display text-lg">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function BuilderPage() {
  const { sceneId } = useParams();
  const navigate = useNavigate();
  const saved = useCustomScenes((s) => s.scenes);
  const save = useCustomScenes((s) => s.save);
  const remove = useCustomScenes((s) => s.remove);
  const editing = sceneId ? saved.find((s) => s.id === sceneId) : undefined;
  const allowLightning = useSettings((s) => s.allowLightning);
  const env = useStageEnv();

  const [draft, setDraft] = useState<Draft | null>(sceneId ? null : newDraft);
  const [thumb, setThumb] = useState<Blob | null>(null);
  const [thumbAt, setThumbAt] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const visualInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const thumbInput = useRef<HTMLInputElement>(null);
  const configInput = useRef<HTMLInputElement>(null);

  // Blobs written during this visit. Anything not referenced by a saved scene
  // is removed when the page closes, so abandoned imports don't eat storage.
  const pending = useRef(new Set<string>());
  useEffect(() => {
    const set = pending.current;
    return () => {
      const keep = new Set<string>();
      for (const s of useCustomScenes.getState().scenes) {
        if (s.visual.kind === 'media') keep.add(s.visual.blobId);
        s.audio.custom?.forEach((c) => keep.add(c.id));
      }
      for (const id of set) if (!keep.has(id)) void deleteBlob(id);
    };
  }, []);

  // Load the scene being edited.
  useEffect(() => {
    if (!sceneId) {
      setDraft(newDraft());
      setThumb(null);
      return;
    }
    if (!editing) {
      setDraft(null);
      return;
    }
    let alive = true;
    void draftFromScene(editing)
      .then((d) => alive && setDraft(d))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
    // Only reload when the route changes, not on every save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneId, !!editing]);

  const update = useCallback((patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d)), []);

  const existingThumb = editing?.thumbnail.startsWith('blob:id:') ? editing.thumbnail.slice(8) : null;
  const savedThumbUrl = useBlobUrl(thumb ? null : existingThumb);
  const [newThumbUrl, setNewThumbUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!thumb) return setNewThumbUrl(null);
    const u = URL.createObjectURL(thumb);
    setNewThumbUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [thumb]);
  const thumbUrl = newThumbUrl ?? savedThumbUrl;

  const preview = useMemo(() => (draft?.media ? toScene(draft, '') : null), [draft]);

  const report = (err: unknown) => {
    const msg = err instanceof MediaError ? err.message : isQuotaError(err) ? 'The browser ran out of storage for this app. Remove downloads or other scenes and try again.' : err instanceof Error ? err.message : 'Something went wrong.';
    setError(msg);
    toast(msg, 'error');
  };

  const importVisual = async (file: File) => {
    if (!draft) return;
    setError(null);
    try {
      const kind = visualKind(file);
      if (file.size > MAX_VISUAL_BYTES) throw new MediaError(`“${file.name}” is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_VISUAL_BYTES)}; try a shorter or more compressed clip.`);
      if (file.size === 0) throw new MediaError(`“${file.name}” is empty.`);
      setBusy(`Checking ${file.name}…`);
      const probe = await probeVisual(file, file.name, kind);
      await ensureRoom(file.size);
      setBusy(`Saving ${file.name} on this device…`);
      const blobId = `media-${uid()}`;
      await putBlob({ id: blobId, blob: file, name: file.name, type: file.type, size: file.size, createdAt: Date.now() });
      pending.current.add(blobId);
      setBusy('Making a thumbnail…');
      const at = kind === 'video' ? Math.min(1, probe.duration / 3) : 0;
      setThumbAt(at);
      setThumb(await captureThumbnail(file, file.name, kind, at));
      setDraft((d) =>
        d
          ? {
              ...d,
              media: { blobId, kind, fileName: file.name, size: file.size, ...probe },
              expectedFile: null,
              title: d.title || file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 60),
            }
          : d,
      );
      if (file.size > WARN_VISUAL_BYTES) toast(`That’s a large file (${formatBytes(file.size)}). It’s stored locally and works, but takes space.`, 'info');
    } catch (err) {
      report(err);
    } finally {
      setBusy(null);
    }
  };

  const importAudio = async (files: FileList | File[]) => {
    if (!draft) return;
    setError(null);
    const list = [...files];
    let slots = MAX_AUDIO_LAYERS - draft.audio.length;
    for (const file of list) {
      if (slots <= 0) {
        report(new MediaError(`You can add up to ${MAX_AUDIO_LAYERS} sound files per scene.`));
        break;
      }
      try {
        if (file.size > MAX_AUDIO_BYTES) throw new MediaError(`“${file.name}” is ${formatBytes(file.size)}. Sound files can be up to ${formatBytes(MAX_AUDIO_BYTES)}.`);
        if (file.size === 0) throw new MediaError(`“${file.name}” is empty.`);
        setBusy(`Checking ${file.name}…`);
        const duration = await probeAudio(file, file.name);
        await ensureRoom(file.size);
        const id = `audio-${uid()}`;
        await putBlob({ id, blob: file, name: file.name, type: file.type || 'audio/mpeg', size: file.size, createdAt: Date.now() });
        pending.current.add(id);
        slots -= 1;
        const name = file.name.replace(/\.[^.]+$/, '').slice(0, 40);
        setDraft((d) => (d ? { ...d, audio: [...d.audio, { id, name, level: 0.6, size: file.size, duration }] } : d));
      } catch (err) {
        report(err);
      } finally {
        setBusy(null);
      }
    }
  };

  const recaptureThumb = async (at: number) => {
    if (!draft?.media) return;
    try {
      const b = await getBlob(draft.media.blobId);
      if (!b) throw new MediaError('The scene’s media is missing from storage.');
      setThumb(await captureThumbnail(b.blob, b.name, draft.media.kind, at));
    } catch (err) {
      report(err);
    }
  };

  const useImageAsThumb = async (file: File) => {
    try {
      if (!file.type.startsWith('image/')) throw new MediaError('Thumbnails must be images.');
      setThumb(await captureThumbnail(file, file.name, 'image'));
    } catch (err) {
      report(err);
    }
  };

  const importConfig = async (file: File) => {
    try {
      if (file.size > 200_000) throw new MediaError('That file is too large to be a scene config.');
      const cfg = parseJson(await file.text(), sceneConfigSchema, 'WindowEscape scene file').scene;
      const tracks = zeroTracks();
      for (const [k, v] of Object.entries(cfg.tracks)) tracks[k as TrackId] = v;
      setDraft((d) => ({
        ...(d ?? newDraft()),
        title: cfg.title,
        description: cfg.description,
        category: cfg.category,
        time: cfg.time,
        brightness: cfg.brightness,
        warmth: cfg.warmth,
        weather: { ...EMPTY_WEATHER, ...cfg.weather, lightning: 0 },
        tracks,
        expectedFile: d?.media ? null : cfg.fileName,
      }));
      const missing = cfg.customAudio.length;
      toast(
        `Loaded “${cfg.title}”.${mediaNote(!!draft?.media, cfg.fileName)}${missing ? ` It used ${missing} sound file${missing === 1 ? '' : 's'} of your own; add ${missing === 1 ? 'it' : 'them'} again below.` : ''}`,
        'success',
      );
    } catch (err) {
      report(err);
    }
  };

  const onSave = async (andPlay: boolean) => {
    if (!draft?.media) return;
    setBusy('Saving…');
    try {
      let thumbnail = editing?.thumbnail ?? '';
      if (thumb) {
        const id = `thumb-${uid()}`;
        await putBlob({ id, blob: thumb, name: 'thumbnail.webp', type: thumb.type, size: thumb.size, createdAt: Date.now() });
        thumbnail = `blob:id:${id}`;
      }
      if (!thumbnail) {
        const b = await getBlob(draft.media.blobId);
        if (b) {
          const t = await captureThumbnail(b.blob, b.name, draft.media.kind, thumbAt);
          const id = `thumb-${uid()}`;
          await putBlob({ id, blob: t, name: 'thumbnail.webp', type: t.type, size: t.size, createdAt: Date.now() });
          thumbnail = `blob:id:${id}`;
        }
      }
      const scene = toScene(draft, thumbnail);
      if (!scene) return;
      // Drop media this edit replaced or removed.
      if (editing) {
        const keep = new Set([scene.visual.kind === 'media' ? scene.visual.blobId : '', ...draft.audio.map((a) => a.id), thumbnail.slice(8)]);
        const old = [editing.visual.kind === 'media' ? editing.visual.blobId : '', ...(editing.audio.custom ?? []).map((c) => c.id), editing.thumbnail.startsWith('blob:id:') ? editing.thumbnail.slice(8) : ''];
        await Promise.all(old.filter((id) => id && !keep.has(id)).map((id) => deleteBlob(id)));
      }
      save(scene);
      pending.current.clear();
      setThumb(null);
      toast(editing ? 'Scene updated.' : 'Scene saved to your collection.', 'success');
      if (andPlay) {
        loadSceneById(scene.id);
        navigate(`/play/${scene.id}`);
      } else if (!editing) navigate(`/create/${scene.id}`, { replace: true });
    } catch (err) {
      report(err);
    } finally {
      setBusy(null);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = [...e.dataTransfer.files];
    const visual = files.find((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
    const audio = files.filter((f) => f.type.startsWith('audio/'));
    if (visual) void importVisual(visual);
    if (audio.length) void importAudio(audio);
    if (!visual && !audio.length && files.length) report(new MediaError('Drop an image, a video or a sound file.'));
  };

  if (sceneId && !editing) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <h1 className="font-display text-3xl">Scene not found</h1>
        <p className="mt-2 text-sm text-mute">It may have been deleted. Only scenes you built can be edited.</p>
        <Link to="/create" className="mt-6 inline-flex h-10 items-center rounded-full bg-amber px-5 text-sm font-medium text-amber-ink">
          Build a new scene
        </Link>
      </div>
    );
  }
  if (!draft) return <div className="py-16 text-center text-sm text-mute" role="status">{error ?? 'Loading scene…'}</div>;

  const hiddenInputs = (
    <>
      <input
        ref={visualInput}
        type="file"
        accept={VISUAL_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose an image or video"
        data-testid="builder-visual-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void importVisual(f);
        }}
      />
      <input
        ref={audioInput}
        type="file"
        accept={AUDIO_ACCEPT}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose sound files"
        data-testid="builder-audio-input"
        onChange={(e) => {
          const f = e.target.files;
          if (f?.length) void importAudio([...f]);
          e.target.value = '';
        }}
      />
      <input
        ref={thumbInput}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a thumbnail image"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void useImageAsThumb(f);
        }}
      />
      <input
        ref={configInput}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a scene file to import"
        data-testid="builder-config-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void importConfig(f);
        }}
      />
    </>
  );

  return (
    <div className="mx-auto max-w-[1400px]">
      {hiddenInputs}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl md:text-5xl">{editing ? 'Edit scene' : 'Build a scene'}</h1>
          <p className="mt-2 max-w-xl text-sm text-mute">Use your own photo or video as the window, layer weather and sound on top. Files stay on this device.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={() => configInput.current?.click()}>
            <FileUp size={15} aria-hidden /> Import scene file
          </Button>
          {editing && (
            <Button variant="ghost" size="sm" onClick={() => downloadJson(sceneToConfig(editing), `${slug(editing.title)}.windowescape-scene.json`)}>
              <FileDown size={15} aria-hidden /> Export
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="mt-5 flex items-start justify-between gap-3 rounded-xl border border-ember/40 bg-ember/10 px-4 py-3 text-sm text-text">
          <span>{error}</span>
          <button type="button" aria-label="Dismiss error" onClick={() => setError(null)} className="text-mute hover:text-text">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
        <div className="space-y-4">
          <div
            className={cn('relative aspect-video overflow-hidden rounded-2xl border bg-black', dragging ? 'border-amber' : 'border-line')}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            {preview ? (
              <Stage
                scene={preview}
                time={draft.time}
                weather={draft.weather}
                playing
                brightness={draft.brightness}
                warmth={draft.warmth}
                quality="auto"
                profile={env.profile}
                reducedMotion={env.reducedMotion}
                allowLightning={allowLightning}
                onError={(m) => setError(m)}
              />
            ) : (
              <button
                type="button"
                onClick={() => visualInput.current?.click()}
                className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center text-dim hover:text-text"
              >
                <ImagePlus size={36} strokeWidth={1.4} aria-hidden />
                <span className="font-display text-xl text-text">{draft.expectedFile ? `Attach “${draft.expectedFile}”` : 'Choose a photo or video'}</span>
                <span className="max-w-sm text-[13px] text-mute">Or drop it here. JPEG, PNG, WebP, MP4 or WebM. Videos loop silently; add sound below.</span>
              </button>
            )}
            {busy && (
              <div className="absolute inset-0 grid place-items-center bg-black/60 text-sm text-text" role="status">
                {busy}
              </div>
            )}
          </div>

          {draft.media && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-mute">
              <span className="min-w-0 truncate">
                {draft.media.fileName} · {formatBytes(draft.media.size)}
                {draft.media.width > 0 && ` · ${draft.media.width}×${draft.media.height}`}
                {draft.media.duration > 0 && ` · ${formatClock(draft.media.duration * 1000)}`}
              </span>
              <Button variant="ghost" size="sm" onClick={() => visualInput.current?.click()}>
                <RefreshCw size={14} aria-hidden /> Replace
              </Button>
            </div>
          )}

          <Panel title="Effects">
            <p className="-mt-2 text-[13px] text-mute">Drawn live over your media. Lightning can be turned on in the player once flashes are allowed in Settings.</p>
            {(['rain', 'snow', 'fog', 'condensation', 'dust'] as const).map((k) => (
              <Slider key={k} label={EFFECT_LABEL[k] ?? k} value={draft.weather[k]} onChange={(v) => update({ weather: { ...draft.weather, [k]: v } })} />
            ))}
            <Slider label="Brightness" min={0.2} max={1.3} value={draft.brightness} onChange={(brightness) => update({ brightness })} format={(v) => `${Math.round(v * 100)}%`} />
            <Slider label="Tone" min={-1} max={1} value={draft.warmth} onChange={(warmth) => update({ warmth })} format={(v) => (Math.abs(v) < 0.02 ? 'Neutral' : v > 0 ? `Warm ${Math.round(v * 100)}` : `Cool ${Math.round(-v * 100)}`)} />
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[13px] text-dim">Effect lighting</span>
              <Segmented<TimeOfDay> label="Effect lighting" value={draft.time} onChange={(time) => update({ time })} options={TIMES_OF_DAY.map((t) => ({ value: t, label: TIME_LABEL[t] }))} />
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="Details">
            <Field label="Name" htmlFor="b-title">
              <input
                id="b-title"
                value={draft.title}
                maxLength={80}
                onChange={(e) => update({ title: e.target.value })}
                placeholder="My window"
                className="h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm text-text placeholder:text-mute"
              />
            </Field>
            <Field label="Description" htmlFor="b-desc">
              <textarea
                id="b-desc"
                value={draft.description}
                maxLength={400}
                rows={2}
                onChange={(e) => update({ description: e.target.value })}
                placeholder="Optional"
                className="w-full resize-none rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm text-text placeholder:text-mute"
              />
            </Field>
            <Field label="Category" htmlFor="b-cat">
              <select
                id="b-cat"
                value={draft.category}
                onChange={(e) => update({ category: e.target.value as CategoryId })}
                className="h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm text-text"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <div className="space-y-2">
              <p className="text-[13px] text-dim">Thumbnail</p>
              <div className="flex items-center gap-3">
                <div className="aspect-video w-36 shrink-0 overflow-hidden rounded-lg bg-surface">
                  {thumbUrl ? <img src={thumbUrl} alt="Scene thumbnail" className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center text-[12px] text-mute">None yet</span>}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Button variant="ghost" size="sm" onClick={() => thumbInput.current?.click()} disabled={!draft.media}>
                    Use another image
                  </Button>
                  {draft.media && (
                    <Button variant="ghost" size="sm" onClick={() => void recaptureThumb(thumbAt)}>
                      From the {draft.media.kind}
                    </Button>
                  )}
                </div>
              </div>
              {draft.media?.kind === 'video' && draft.media.duration > 1 && (
                <Slider
                  label="Frame"
                  min={0}
                  max={Math.max(0.1, draft.media.duration - 0.1)}
                  step={0.1}
                  value={Math.min(thumbAt, draft.media.duration)}
                  onChange={setThumbAt}
                  format={(v) => formatClock(v * 1000)}
                />
              )}
            </div>
          </Panel>

          <Panel title="Sound">
            <p className="-mt-2 text-[13px] text-mute">Starting levels. You can change them any time in the player’s mixer.</p>
            {TRACK_IDS.map((t) => (
              <Slider key={t} label={TRACK_LABELS[t]} value={draft.tracks[t]} onChange={(v) => update({ tracks: { ...draft.tracks, [t]: v } })} />
            ))}
            <div className="border-t border-line pt-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm">Your sound files</p>
                <Button variant="ghost" size="sm" disabled={draft.audio.length >= MAX_AUDIO_LAYERS || !!busy} onClick={() => audioInput.current?.click()}>
                  <Music size={14} aria-hidden /> Add
                </Button>
              </div>
              {draft.audio.length === 0 ? (
                <p className="text-[13px] text-mute">Up to {MAX_AUDIO_LAYERS} files, looped. MP3, M4A, OGG or WAV.</p>
              ) : (
                <ul className="space-y-2">
                  {draft.audio.map((a) => (
                    <li key={a.id} className="flex items-center gap-2">
                      <Slider
                        className="min-w-0 flex-1"
                        label={a.name}
                        value={a.level}
                        onChange={(v) => update({ audio: draft.audio.map((x) => (x.id === a.id ? { ...x, level: v } : x)) })}
                      />
                      <button
                        type="button"
                        aria-label={`Remove ${a.name}`}
                        onClick={() => update({ audio: draft.audio.filter((x) => x.id !== a.id) })}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-mute hover:bg-surface hover:text-text"
                      >
                        <X size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" disabled={!draft.media || !!busy} onClick={() => void onSave(true)}>
              <Play size={16} aria-hidden /> Save and play
            </Button>
            <Button variant="ghost" disabled={!draft.media || !!busy} onClick={() => void onSave(false)}>
              Save
            </Button>
            {editing && (
              <span className="ml-auto">
                <ConfirmButton
                  confirmLabel="Delete scene and its files"
                  onConfirm={async () => {
                    await remove(editing.id);
                    useLibrary.getState().forgetScene(editing.id);
                    toast('Scene deleted.', 'success');
                    navigate('/collection');
                  }}
                >
                  <Trash2 size={14} aria-hidden /> Delete
                </ConfirmButton>
              </span>
            )}
          </div>
          {!draft.media && <p className="text-[13px] text-mute">Add a photo or video to save the scene.</p>}
        </div>
      </div>
    </div>
  );
}

function mediaNote(hasMedia: boolean, fileName: string) {
  return hasMedia ? '' : ` Attach its media file (“${fileName}”) to finish.`;
}

