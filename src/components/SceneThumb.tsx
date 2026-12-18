import { useEffect, useRef, useState } from 'react';
import type { SceneDefinition } from '@/data/types';
import { getBlob } from '@/lib/idb';
import { hashString } from '@/lib/rng';
import { cn } from '@/lib/cn';

/** Object URL for a blob stored in IndexedDB; revoked on unmount. */
export function useBlobUrl(blobId: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blobId) return;
    let u: string | null = null;
    let alive = true;
    void getBlob(blobId).then((b) => {
      if (!alive || !b) return;
      u = URL.createObjectURL(b.blob);
      setUrl(u);
    });
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [blobId]);
  return url;
}

/**
 * A scene's thumbnail. Built-in thumbnails are pre-rendered images; if one
 * is missing we render a still from the scene itself rather than show a
 * placeholder that doesn't match what plays.
 */
export function SceneThumb({ scene, className, eager }: { scene: SceneDefinition; className?: string; eager?: boolean }) {
  const blobId = scene.thumbnail.startsWith('blob:id:') ? scene.thumbnail.slice(8) : null;
  const blobUrl = useBlobUrl(blobId);
  const [failed, setFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const src = blobId ? blobUrl : scene.thumbnail;
  const procedural = scene.visual.kind === 'procedural' ? scene.visual.recipe : null;

  useEffect(() => {
    if (!failed || !procedural || !canvasRef.current) return;
    const c = canvasRef.current;
    let cancelled = false;
    void import('@/engine/visual/renderer').then(({ renderStill }) => {
      if (cancelled) return;
      renderStill(c, { recipe: procedural, time: scene.time.default, seed: hashString(scene.id), scenery: scene.journey?.stages[0]?.scenery }, {
        w: 480,
        h: 270,
        t: 7,
        loopSec: 3600,
        layers: 'all',
        detail: 0.6,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [failed, procedural, scene]);

  return (
    // Callers may position it absolutely; only default to relative otherwise.
    <div className={cn(/\b(absolute|fixed)\b/.test(className ?? '') ? null : 'relative', 'overflow-hidden bg-surface', className)}>
      {src && !failed && (
        <img
          src={src}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      {failed && procedural && <canvas ref={canvasRef} aria-hidden className="absolute inset-0 h-full w-full object-cover" />}
    </div>
  );
}
