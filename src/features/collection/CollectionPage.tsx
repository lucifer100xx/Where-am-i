import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Pencil, Play, Trash2 } from 'lucide-react';
import { useAllScenes } from '@/data/registry';
import type { SceneDefinition } from '@/data/types';
import { useLibrary, type ScenePreset } from '@/store/library';
import { usePlayer } from '@/store/player';
import { useCustomScenes } from '@/store/custom';
import { useDownloads, removeDownload } from '@/offline/downloads';
import { SceneCard } from '@/components/SceneCard';
import { SceneThumb } from '@/components/SceneThumb';
import { Button, EmptyState } from '@/components/ui';
import { formatBytes, formatDuration, relativeTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { TRACK_LABELS } from '@/engine/audio/tracks';
import { toast } from '@/store/toast';

const TABS = [
  { id: 'favorites', label: 'Favorites' },
  { id: 'recent', label: 'Recently played' },
  { id: 'downloads', label: 'Downloaded' },
  { id: 'yours', label: 'Your scenes' },
  { id: 'presets', label: 'Presets' },
  { id: 'history', label: 'History' },
] as const;
type Tab = (typeof TABS)[number]['id'];

function Grid({ scenes }: { scenes: SceneDefinition[] }) {
  return (
    <ul className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {scenes.map((s) => (
        <li key={s.id}>
          <SceneCard scene={s} />
        </li>
      ))}
    </ul>
  );
}

export function applyScenePreset(p: ScenePreset, scene: SceneDefinition) {
  usePlayer.getState().loadScene(scene);
  usePlayer.setState({ levels: p.levels, master: p.master, weather: p.weather, time: p.time, brightness: p.brightness, warmth: p.warmth });
}

export function CollectionPage() {
  const [tab, setTab] = useState<Tab>('favorites');
  const all = useAllScenes();
  const byId = useMemo(() => new Map(all.map((s) => [s.id, s])), [all]);
  const lib = useLibrary();
  const downloads = useDownloads((s) => s.items);
  const removeCustom = useCustomScenes((s) => s.remove);
  const navigate = useNavigate();
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((s): s is SceneDefinition => !!s);
  const downloaded = Object.values(downloads).filter((d) => d.status === 'complete');
  const yours = all.filter((s) => s.collection === 'custom');
  const totalTime = lib.history.reduce((a, h) => a + h.seconds, 0);

  return (
    <div className="mx-auto max-w-[1500px]">
      <h1 className="font-display text-4xl md:text-5xl">My collection</h1>
      <div role="tablist" aria-label="Collection sections" className="scrollbar-none -mx-5 mt-6 flex gap-2 overflow-x-auto px-5 md:mx-0 md:px-0">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={cn('h-9 shrink-0 rounded-full px-4 text-[13.5px]', tab === t.id ? 'bg-text font-medium' : 'bg-surface text-dim hover:text-text')}
            style={tab === t.id ? { color: 'var(--bg)' } : undefined}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-8">
        {tab === 'favorites' &&
          (lib.favorites.length ? (
            <Grid scenes={pick(lib.favorites)} />
          ) : (
            <EmptyState title="No favorites yet">Tap the heart on any scene and it will wait for you here.</EmptyState>
          ))}

        {tab === 'recent' &&
          (lib.recents.length ? (
            <Grid scenes={pick(lib.recents.map((r) => r.sceneId))} />
          ) : (
            <EmptyState title="Nothing played yet">Scenes you play show up here.</EmptyState>
          ))}

        {tab === 'downloads' &&
          (downloaded.length ? (
            <ul className="flex flex-col gap-3">
              {downloaded.map((d) => {
                const s = byId.get(d.sceneId);
                if (!s) return null;
                return (
                  <li key={d.sceneId} className="flex items-center gap-4 rounded-2xl bg-surface p-3">
                    <SceneThumb scene={s} className="h-14 w-24 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-lg">{s.title}</p>
                      <p className="text-[12.5px] text-mute">
                        {d.quality} · {formatBytes(d.total)} · verified
                      </p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => navigate(`/play/${s.id}`)}>
                      <Play size={14} /> Play
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void removeDownload(s.id)} aria-label={`Remove download of ${s.title}`}>
                      <Trash2 size={14} />
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No downloads">
              Scenes with video loops can be saved for offline use from the player&rsquo;s Quality panel. Live-rendered scenes always work offline.
            </EmptyState>
          ))}

        {tab === 'yours' &&
          (yours.length ? (
            <ul className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {yours.map((s) => (
                <li key={s.id}>
                  <SceneCard scene={s} />
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="ghost" onClick={() => navigate(`/create/${s.id}`)}>
                      <Pencil size={13} /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        if (!window.confirm(`Delete "${s.title}"? Its imported media will be removed from this device.`)) return;
                        void removeCustom(s.id).then(() => {
                          lib.forgetScene(s.id);
                          toast(`Deleted ${s.title}.`);
                        });
                      }}
                    >
                      <Trash2 size={13} /> Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="You haven't built a scene yet"
              action={
                <Link to="/create" className="inline-flex h-10 items-center rounded-full bg-amber px-5 text-sm font-medium text-amber-ink">
                  Create a scene
                </Link>
              }
            >
              Bring your own photo or video, layer rain and sound over it. It all stays on this device.
            </EmptyState>
          ))}

        {tab === 'presets' && (
          <div className="grid gap-10 lg:grid-cols-2">
            <section aria-labelledby="scene-presets">
              <h2 id="scene-presets" className="mb-3 font-display text-xl">
                Scene presets
              </h2>
              {lib.scenePresets.length ? (
                <ul className="flex flex-col gap-2">
                  {lib.scenePresets.map((p) => {
                    const s = byId.get(p.sceneId);
                    if (!s) return null;
                    return (
                      <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3">
                        <SceneThumb scene={s} className="h-12 w-20 shrink-0 rounded-lg" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm">{p.name}</p>
                          <p className="text-[12px] text-mute">{relativeTime(p.createdAt)}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            applyScenePreset(p, s);
                            navigate(`/play/${s.id}`);
                          }}
                        >
                          <Play size={13} /> Open
                        </Button>
                        <button type="button" aria-label={`Delete preset ${p.name}`} onClick={() => lib.removeScenePreset(p.id)} className="p-2 text-mute hover:text-ember">
                          <Trash2 size={14} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState title="No scene presets">Save one from the player&rsquo;s Atmosphere panel.</EmptyState>
              )}
            </section>
            <section aria-labelledby="sound-presets">
              <h2 id="sound-presets" className="mb-3 font-display text-xl">
                Saved sound mixes
              </h2>
              {lib.soundPresets.length ? (
                <ul className="flex flex-col gap-2">
                  {lib.soundPresets.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{p.name}</p>
                        <p className="truncate text-[12px] text-mute">
                          {Object.entries(p.levels)
                            .filter(([, v]) => v > 0)
                            .map(([k]) => TRACK_LABELS[k as keyof typeof TRACK_LABELS] ?? 'Custom')
                            .join(', ') || 'Silence'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!usePlayer.getState().sceneId}
                        onClick={() => {
                          usePlayer.getState().setLevels(p.levels);
                          toast(`Applied "${p.name}" to the current scene.`);
                        }}
                      >
                        Apply
                      </Button>
                      <button type="button" aria-label={`Delete mix ${p.name}`} onClick={() => lib.removeSoundPreset(p.id)} className="p-2 text-mute hover:text-ember">
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No saved mixes">Save one from the player&rsquo;s Sound panel.</EmptyState>
              )}
            </section>
          </div>
        )}

        {tab === 'history' &&
          (lib.history.length ? (
            <section>
              <p className="mb-4 text-sm text-dim">
                {lib.history.length} sessions · {formatDuration(totalTime)} in total. Stored only on this device.
              </p>
              <ul className="divide-y divide-line rounded-2xl bg-surface">
                {lib.history.slice(0, 100).map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                    <span className="min-w-0 truncate">
                      {byId.get(h.sceneId)?.title ?? 'Deleted scene'} <span className="capitalize text-mute">· {h.mode}</span>
                    </span>
                    <span className="shrink-0 text-[12.5px] text-mute">
                      {formatDuration(h.seconds)} · {relativeTime(h.startedAt)}
                    </span>
                  </li>
                ))}
              </ul>
              <Button className="mt-4" size="sm" variant="danger" onClick={() => window.confirm('Clear your listening history?') && lib.clearHistory()}>
                Clear history
              </Button>
            </section>
          ) : (
            <EmptyState title="No sessions yet">Sessions longer than 20 seconds are recorded here, on this device only.</EmptyState>
          ))}
      </div>
    </div>
  );
}
