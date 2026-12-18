import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Heart, Play, Search, X, RotateCcw } from 'lucide-react';
import { CATEGORIES, CURATED, SCENES, sceneCategories } from '@/data/scenes';
import { useAllScenes, useScene } from '@/data/registry';
import type { CategoryId, SceneDefinition } from '@/data/types';
import { useLibrary } from '@/store/library';
import { usePlayer, sceneWeather } from '@/store/player';
import { SceneCard, SceneRow } from '@/components/SceneCard';
import { SceneThumb } from '@/components/SceneThumb';
import { SectionTitle, EmptyState } from '@/components/ui';
import { relativeTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useStageEnv } from '@/features/player/useStageEnv';
import { profileSettings } from '@/engine/visual/profiles';

/** Featured scene rotates daily. */
function featuredScene(): SceneDefinition {
  const day = Math.floor(Date.now() / 86_400_000);
  return SCENES[day % SCENES.length]!;
}

function useInView<T extends Element>(ref: React.RefObject<T | null>) {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return inView;
}

// The live hero loads the visual engine on demand; the thumbnail shows meanwhile.
const Stage = lazy(() => import('@/features/player/Stage').then((m) => ({ default: m.Stage })));

function Hero({ scene }: { scene: SceneDefinition }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const { profile, profileId, reducedMotion } = useStageEnv();
  const fav = useLibrary((s) => s.favorites.includes(scene.id));
  const toggleFav = useLibrary((s) => s.toggleFavorite);
  const live = profileId !== 'eco' && !reducedMotion;
  const previewProfile = useMemo(() => ({ ...profileSettings('eco'), maxFps: 30, detail: Math.min(0.6, profile.detail) }), [profile.detail]);
  const weather = useMemo(() => sceneWeather(scene), [scene]);
  return (
    <section ref={ref} aria-labelledby="featured-title" className="relative -mx-5 overflow-hidden md:mx-0 md:rounded-3xl">
      <div className="relative aspect-[4/5] w-full sm:aspect-[16/9] lg:aspect-[21/9]">
        <SceneThumb scene={scene} eager className="absolute inset-0" />
        {live && (
          <Suspense fallback={null}>
          <Stage
            scene={scene}
            time={scene.time.default}
            scenery={scene.journey?.stages[0]?.scenery}
            weather={weather}
            playing={inView}
            brightness={1}
            warmth={0}
            quality="live"
            profile={previewProfile}
            reducedMotion={reducedMotion}
            allowLightning={false}
          />
          </Suspense>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
        <div className="on-stage absolute inset-x-0 bottom-0 flex flex-col gap-4 p-6 md:flex-row md:items-end md:justify-between md:p-10">
          <div className="max-w-xl">
            <p className="text-[12px] uppercase tracking-[0.18em] text-dim">Today&rsquo;s window</p>
            <h1 id="featured-title" className="mt-2 font-display text-4xl leading-[1.05] md:text-6xl">
              {scene.title}
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-dim md:text-base">{scene.description}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link to={`/play/${scene.id}`} className="inline-flex h-12 items-center gap-2 rounded-full bg-[#f3ecdc] px-6 text-[15px] font-medium text-[#1a1916]">
              <Play size={18} fill="currentColor" /> Step inside
            </Link>
            <button
              type="button"
              onClick={() => toggleFav(scene.id)}
              aria-pressed={fav}
              aria-label={fav ? 'Remove from favorites' : 'Add to favorites'}
              className="grid h-12 w-12 place-items-center rounded-full bg-white/10 backdrop-blur"
            >
              <Heart size={18} fill={fav ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function ContinueCard() {
  const sceneId = usePlayer((s) => s.sceneId);
  const lastActive = usePlayer((s) => s.lastActive);
  const scene = useScene(sceneId);
  const navigate = useNavigate();
  if (!scene) return null;
  return (
    <button
      type="button"
      onClick={() => navigate(`/play/${scene.id}`)}
      className="group flex w-full items-center gap-4 rounded-2xl bg-surface p-3 text-left ring-1 ring-line transition hover:ring-line-strong md:max-w-lg"
    >
      <SceneThumb scene={scene} className="h-16 w-28 shrink-0 rounded-xl" />
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] uppercase tracking-[0.14em] text-mute">Continue where you left off</span>
        <span className="mt-0.5 block truncate font-display text-lg text-text">{scene.title}</span>
        <span className="block text-[12.5px] text-mute">Last opened {relativeTime(lastActive)}</span>
      </span>
      <RotateCcw size={18} className="mr-2 text-dim transition group-hover:text-text" aria-hidden />
    </button>
  );
}

export function ExplorePage() {
  const all = useAllScenes();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<CategoryId | 'all'>('all');
  const favorites = useLibrary((s) => s.favorites);
  const recents = useLibrary((s) => s.recents);
  const featured = useMemo(featuredScene, []);
  const byId = useMemo(() => new Map(all.map((s) => [s.id, s])), [all]);

  const filtering = query.trim() !== '' || cat !== 'all';
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((s) => {
      if (cat !== 'all' && !sceneCategories(s).includes(cat)) return false;
      if (!q) return true;
      return [s.title, s.description, ...s.tags].some((t) => t.toLowerCase().includes(q));
    });
  }, [all, query, cat]);

  const recentScenes = recents.map((r) => byId.get(r.sceneId)).filter((s): s is SceneDefinition => !!s);
  const favScenes = favorites.map((id) => byId.get(id)).filter((s): s is SceneDefinition => !!s);
  const customScenes = all.filter((s) => s.collection === 'custom');

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-10 md:gap-12">
      <Hero scene={featured} />
      <ContinueCard />

      <div className="flex flex-col gap-4">
        <div className="relative md:max-w-md">
          <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search rain, train, ocean, Bengal…"
            aria-label="Search scenes"
            className="h-11 w-full rounded-full bg-surface pl-11 pr-10 text-sm text-text placeholder:text-mute focus:outline-none focus-visible:ring-2 focus-visible:ring-amber"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-mute hover:text-text">
              <X size={16} />
            </button>
          )}
        </div>
        <div role="tablist" aria-label="Categories" className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0">
          {[{ id: 'all' as const, label: 'All' }, ...CATEGORIES].map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={cat === c.id}
              onClick={() => setCat(c.id)}
              className={cn(
                'h-9 shrink-0 rounded-full px-4 text-[13.5px] transition',
                cat === c.id ? 'bg-text font-medium' : 'bg-surface text-dim hover:text-text',
              )}
              style={cat === c.id ? { color: 'var(--bg)' } : undefined}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {filtering ? (
        <section aria-labelledby="results-title">
          <SectionTitle id="results-title">
            {results.length} {results.length === 1 ? 'scene' : 'scenes'}
          </SectionTitle>
          {results.length ? (
            <ul className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {results.map((s) => (
                <li key={s.id}>
                  <SceneCard scene={s} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nothing matches that">Try a different word, or clear the category filter.</EmptyState>
          )}
        </section>
      ) : (
        <>
          {recentScenes.length > 0 && (
            <section aria-labelledby="recent-title">
              <SectionTitle id="recent-title">Recently played</SectionTitle>
              <SceneRow scenes={recentScenes} label="Recently played" />
            </section>
          )}
          {favScenes.length > 0 && (
            <section aria-labelledby="fav-title">
              <SectionTitle id="fav-title" action={<Link to="/collection" className="text-[13px] text-dim hover:text-text">See all</Link>}>
                Favorites
              </SectionTitle>
              <SceneRow scenes={favScenes} label="Favorites" />
            </section>
          )}
          {CURATED.map((c) => (
            <section key={c.id} aria-labelledby={`c-${c.id}`}>
              <SectionTitle id={`c-${c.id}`}>
                {c.title} <span className="ml-2 font-sans text-[13px] text-mute">{c.blurb}</span>
              </SectionTitle>
              <SceneRow scenes={c.sceneIds.map((id) => byId.get(id)).filter((s): s is SceneDefinition => !!s)} label={c.title} />
            </section>
          ))}
          {customScenes.length > 0 && (
            <section aria-labelledby="yours-title">
              <SectionTitle id="yours-title">Your scenes</SectionTitle>
              <SceneRow scenes={customScenes} label="Your scenes" />
            </section>
          )}
          <section aria-labelledby="all-title">
            <SectionTitle id="all-title">Every window</SectionTitle>
            <ul className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {all
                .filter((s) => s.collection !== 'custom')
                .map((s) => (
                  <li key={s.id}>
                    <SceneCard scene={s} />
                  </li>
                ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
