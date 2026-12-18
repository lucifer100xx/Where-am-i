import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppShell } from '@/app/AppShell';
import { useAppRuntime } from '@/app/runtime';
import { ExplorePage } from '@/features/explore/ExplorePage';
import { Toaster } from '@/components/Toaster';
import { whenHydrated } from '@/store/persist';
import { useSettings } from '@/store/settings';
import { useLibrary } from '@/store/library';
import { usePlayer } from '@/store/player';
import { useFocus } from '@/store/focus';
import { useSleep } from '@/store/sleep';
import { useDesk } from '@/store/desk';
import { useCustomScenes } from '@/store/custom';
import { reconcileDownloads } from '@/offline/downloads';
import { UpdatePrompt } from '@/offline/UpdatePrompt';

const PlayerPage = lazy(() => import('@/features/player/PlayerPage').then((m) => ({ default: m.PlayerPage })));
const CollectionPage = lazy(() => import('@/features/collection/CollectionPage').then((m) => ({ default: m.CollectionPage })));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const BuilderPage = lazy(() => import('@/features/builder/BuilderPage').then((m) => ({ default: m.BuilderPage })));

const PERSISTED = [useSettings, useLibrary, usePlayer, useFocus, useSleep, useDesk, useCustomScenes];

function Loading() {
  return (
    <div className="grid min-h-[50vh] place-items-center text-sm text-mute" role="status">
      Loading…
    </div>
  );
}

function Runtime() {
  useAppRuntime();
  return null;
}

export default function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void whenHydrated(PERSISTED).then(() => {
      if (!alive) return;
      // A session never resumes "playing" on load: audio needs a fresh gesture.
      usePlayer.setState({ playing: false });
      setReady(true);
      void reconcileDownloads();
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!ready) return <Loading />;
  return (
    <BrowserRouter>
      <Runtime />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/play/:sceneId?" element={<PlayerPage />} />
          <Route element={<AppShell />}>
            <Route index element={<ExplorePage />} />
            <Route path="collection" element={<CollectionPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="create/:sceneId?" element={<BuilderPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
      <Toaster />
      <UpdatePrompt />
    </BrowserRouter>
  );
}

function NotFound() {
  return (
    <div className="py-24 text-center">
      <p className="font-display text-3xl">Nothing out this window</p>
      <a href="/" className="mt-4 inline-block text-amber underline-offset-4 hover:underline">
        Back to Explore
      </a>
    </div>
  );
}
