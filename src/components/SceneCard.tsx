import { Link } from 'react-router';
import { CheckCircle2, Heart, Film, Sparkles } from 'lucide-react';
import type { SceneDefinition } from '@/data/types';
import { CATEGORIES } from '@/data/scenes';
import { useLibrary } from '@/store/library';
import { useDownloads } from '@/offline/downloads';
import { cn } from '@/lib/cn';
import { SceneThumb } from './SceneThumb';

export function sourceLabel(scene: SceneDefinition): string {
  if (scene.visual.kind === 'media') return scene.visual.media === 'video' ? 'Your video' : 'Your image';
  return scene.video?.length ? 'Video loop' : 'Live render';
}

export function SceneCard({ scene, size = 'md', className }: { scene: SceneDefinition; size?: 'md' | 'lg'; className?: string }) {
  const fav = useLibrary((s) => s.favorites.includes(scene.id));
  const toggle = useLibrary((s) => s.toggleFavorite);
  const dl = useDownloads((s) => s.items[scene.id]);
  const cat = scene.custom ? 'Your scene' : (CATEGORIES.find((c) => c.id === scene.category)?.label ?? '');
  return (
    <div className={cn('group relative', className)}>
      <Link to={`/play/${scene.id}`} className="block rounded-xl focus-visible:outline-offset-4" aria-label={`Play ${scene.title}`}>
        <SceneThumb
          scene={scene}
          className={cn(
            'aspect-video rounded-xl ring-1 ring-line transition duration-500 ease-out group-hover:ring-line-strong',
            size === 'lg' && 'md:aspect-[16/9]',
          )}
        />
        <div className="mt-2.5 flex items-start justify-between gap-3 pr-1">
          <div className="min-w-0">
            <h3 className="truncate font-display text-[17px] leading-tight text-text">{scene.title}</h3>
            <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-mute">
              <span>{cat}</span>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-1">
                {scene.video?.length ? <Film size={12} aria-hidden /> : <Sparkles size={12} aria-hidden />}
                {sourceLabel(scene)}
              </span>
              {dl?.status === 'complete' && (
                <span className="inline-flex items-center gap-1 text-moss" title="Downloaded for offline">
                  <CheckCircle2 size={12} aria-hidden />
                  <span className="sr-only">Downloaded</span>
                </span>
              )}
            </p>
          </div>
        </div>
      </Link>
      <button
        type="button"
        onClick={() => toggle(scene.id)}
        aria-pressed={fav}
        aria-label={fav ? `Remove ${scene.title} from favorites` : `Add ${scene.title} to favorites`}
        className={cn(
          'absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-black/35 text-[#f3ecdc] backdrop-blur-sm transition',
          fav ? 'opacity-100' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100',
        )}
      >
        <Heart size={16} fill={fav ? 'currentColor' : 'none'} />
      </button>
    </div>
  );
}

/** Horizontal, swipeable row of cards. */
export function SceneRow({ scenes, label }: { scenes: SceneDefinition[]; label: string }) {
  return (
    <ul aria-label={label} className="scrollbar-none -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 md:-mx-10 md:px-10">
      {scenes.map((s) => (
        <li key={s.id} className="w-[72%] shrink-0 snap-start sm:w-[44%] lg:w-[30%] xl:w-[23%]">
          <SceneCard scene={s} />
        </li>
      ))}
    </ul>
  );
}
