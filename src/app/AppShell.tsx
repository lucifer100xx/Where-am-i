import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Compass, Library, MonitorPlay, Settings, PanelLeftClose, PanelLeftOpen, Plus, WifiOff, Download, Pause, Play, Maximize2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useOnline } from '@/lib/platform';
import { cn } from '@/lib/cn';
import { usePlayer } from '@/store/player';
import { useScene } from '@/data/registry';
import { useDownloads } from '@/offline/downloads';
import { Wordmark, LogoMark } from '@/components/Logo';
import { SceneThumb } from '@/components/SceneThumb';
import { togglePlayback } from './playback';

const NAV = [
  { to: '/', label: 'Explore', icon: Compass, end: true },
  { to: '/collection', label: 'Collection', icon: Library },
  { to: '/play', label: 'Player', icon: MonitorPlay },
  { to: '/create', label: 'Create', icon: Plus, desktopOnly: true },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function StatusPill() {
  const online = useOnline();
  const items = useDownloads((s) => s.items);
  const active = useMemo(() => Object.values(items).filter((i) => i.status === 'downloading' || i.status === 'verifying'), [items]);
  const navigate = useNavigate();
  const pct = active.length ? Math.round((active.reduce((a, i) => a + i.received, 0) / Math.max(1, active.reduce((a, i) => a + i.total, 0))) * 100) : 0;
  return (
    <div className="flex items-center gap-2" aria-live="polite">
      {active.length > 0 && (
        <button
          type="button"
          onClick={() => navigate('/settings#storage')}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface px-3 text-[12.5px] text-dim"
          aria-label={`${active.length} download${active.length > 1 ? 's' : ''} in progress, ${pct}%`}
        >
          <Download size={14} aria-hidden /> {pct}%
        </button>
      )}
      <span
        className={cn('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px]', online ? 'text-mute' : 'bg-ember/15 text-ember')}
        role="status"
      >
        {online ? (
          <>
            <span className="h-1.5 w-1.5 rounded-full bg-moss" aria-hidden /> Online
          </>
        ) : (
          <>
            <WifiOff size={14} aria-hidden /> Offline
          </>
        )}
      </span>
    </div>
  );
}

function MiniPlayer({ compact }: { compact?: boolean }) {
  const sceneId = usePlayer((s) => s.sceneId);
  const playing = usePlayer((s) => s.playing);
  const scene = useScene(sceneId);
  const navigate = useNavigate();
  if (!scene) return null;
  return (
    <div className={cn('flex items-center gap-3 rounded-2xl bg-surface p-2 ring-1 ring-line', compact && 'shadow-xl shadow-black/30')}>
      <button type="button" onClick={() => navigate(`/play/${scene.id}`)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Open ${scene.title} in the player`}>
        <SceneThumb scene={scene} className="h-10 w-16 shrink-0 rounded-lg" />
        <span className="min-w-0">
          <span className="block truncate text-sm text-text">{scene.title}</span>
          <span className="block text-[12px] text-mute">{playing ? 'Playing' : 'Paused'}</span>
        </span>
      </button>
      <button type="button" onClick={togglePlayback} aria-label={playing ? 'Pause' : 'Play'} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-text text-bg">
        {playing ? <Pause size={16} style={{ color: 'var(--bg)' }} /> : <Play size={16} style={{ color: 'var(--bg)' }} />}
      </button>
      <button type="button" onClick={() => navigate(`/play/${scene.id}`)} aria-label="Expand player" className="hidden h-9 w-9 shrink-0 place-items-center rounded-full text-dim hover:text-text md:grid">
        <Maximize2 size={15} />
      </button>
    </div>
  );
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const sceneId = usePlayer((s) => s.sceneId);
  const loc = useLocation();
  const playerHref = sceneId ? `/play/${sceneId}` : '/play';
  return (
    <div className="flex min-h-full">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-amber focus:px-4 focus:py-2 focus:text-amber-ink">
        Skip to content
      </a>
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-raise px-3 py-5 transition-[width] duration-300 md:flex',
          collapsed ? 'w-[76px]' : 'w-60',
        )}
        aria-label="Main navigation"
      >
        <div className={cn('mb-8 flex items-center px-2', collapsed ? 'justify-center' : 'justify-between')}>
          {collapsed ? <LogoMark /> : <Wordmark />}
        </div>
        <nav className="flex flex-col gap-1">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to === '/play' ? playerHref : n.to}
              end={n.end}
              title={collapsed ? n.label : undefined}
              className={({ isActive }) =>
                cn(
                  'flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition',
                  (isActive || (n.to === '/play' && loc.pathname.startsWith('/play'))) ? 'bg-surface text-text' : 'text-dim hover:bg-surface/60 hover:text-text',
                  collapsed && 'justify-center px-0',
                )
              }
            >
              <n.icon size={18} aria-hidden />
              <span className={cn(collapsed && 'sr-only')}>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          {!collapsed && <MiniPlayer />}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={cn('flex h-9 items-center gap-2 rounded-xl px-3 text-[13px] text-mute hover:text-text', collapsed && 'justify-center px-0')}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            {!collapsed && 'Collapse'}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="pt-safe sticky top-0 z-20 flex items-center justify-between bg-bg/85 px-5 py-3 backdrop-blur-md md:px-10 md:py-4">
          <div className="md:hidden">
            <Wordmark />
          </div>
          <div className="hidden md:block" />
          <StatusPill />
        </header>
        <main id="main" className="flex-1 px-5 pb-36 md:px-10 md:pb-16">
          <Outlet />
        </main>
      </div>

      {/* Mobile: mini player above the bottom navigation */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-raise/95 backdrop-blur-md md:hidden">
        {sceneId && (
          <div className="px-3 pt-2">
            <MiniPlayer />
          </div>
        )}
        <nav aria-label="Main navigation" className="flex justify-around px-2 py-1.5">
          {NAV.filter((n) => !n.desktopOnly).map((n) => (
            <NavLink
              key={n.to}
              to={n.to === '/play' ? playerHref : n.to}
              end={n.end}
              className={({ isActive }) =>
                cn('flex min-w-16 flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px]', isActive ? 'text-text' : 'text-mute')
              }
            >
              <n.icon size={20} aria-hidden />
              {n.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
