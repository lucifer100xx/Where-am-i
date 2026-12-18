import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type KeyboardEvent as RKeyboardEvent, type ReactNode } from 'react';
import { Pause, Play, RotateCcw, SkipForward, Plus, Trash2, Eye, EyeOff, LayoutGrid } from 'lucide-react';
import type { JourneyStage, SceneDefinition } from '@/data/types';
import { useFocus, remaining, dayKey } from '@/store/focus';
import { useSleep } from '@/store/sleep';
import { usePlayer } from '@/store/player';
import { useSettings } from '@/store/settings';
import { useDesk, type WidgetId } from '@/store/desk';
import { formatClock, formatDuration, timeOfDayGreeting } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Segmented } from '@/components/ui';
import { useNow } from '@/features/player/useNow';
import { SleepTimerControls } from '@/features/player/panels';

const card = 'stage-glass rounded-3xl p-5 on-stage';

// ─── Shared widgets ────────────────────────────────────────────────────────

export function FocusTimerWidget({ large }: { large?: boolean }) {
  const timer = useFocus((s) => s.timer);
  const config = useFocus((s) => s.config);
  const { start, pause, reset, skip } = useFocus.getState();
  const now = useNow(500);
  const left = remaining(timer, now);
  const label = timer.phase === 'work' ? 'Focus' : timer.phase === 'short' ? 'Short break' : 'Long break';
  return (
    <div>
      <p className="text-[12px] uppercase tracking-[0.16em] text-dim">{label}</p>
      <p className={cn('font-display tabular-nums leading-none', large ? 'mt-2 text-7xl md:text-8xl' : 'mt-1 text-5xl')} role="timer" aria-label={`${label}, ${formatClock(left)} left`}>
        {formatClock(left)}
      </p>
      <div className="mt-3 flex items-center gap-1.5" aria-label={`Round ${Math.min(timer.round + 1, config.rounds)} of ${config.rounds}`}>
        {Array.from({ length: config.rounds }, (_, i) => (
          <span key={i} className={cn('h-1.5 w-6 rounded-full', i < timer.round ? 'bg-[#d6a256]' : 'bg-white/20')} />
        ))}
      </div>
      <div className="mt-4 flex items-center gap-2">
        {timer.status === 'running' ? (
          <Button size="sm" variant="ghost" onClick={pause}>
            <Pause size={14} /> Pause
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={start}>
            <Play size={14} /> {timer.status === 'paused' ? 'Resume' : 'Start'}
          </Button>
        )}
        <button type="button" onClick={reset} aria-label="Reset timer" className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10">
          <RotateCcw size={15} />
        </button>
        <button type="button" onClick={skip} aria-label="Skip to next phase" className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10">
          <SkipForward size={15} />
        </button>
      </div>
    </div>
  );
}

export function TaskList({ max }: { max?: number }) {
  const tasks = useFocus((s) => s.tasks);
  const { addTask, toggleTask, removeTask, clearDone } = useFocus.getState();
  const [text, setText] = useState('');
  const shown = max ? tasks.slice(0, max) : tasks;
  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          addTask(text);
          setText('');
        }}
        className="flex gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a task"
          aria-label="New task"
          maxLength={200}
          className="h-9 min-w-0 flex-1 rounded-full px-4 text-sm placeholder:text-[#a79e8e] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d6a256]"
          style={{ background: 'rgb(255 255 255 / 0.08)' }}
        />
        <button type="submit" aria-label="Add task" className="grid h-9 w-9 place-items-center rounded-full hover:bg-white/10">
          <Plus size={16} />
        </button>
      </form>
      {shown.length > 0 && (
        <ul className="mt-3 flex flex-col gap-0.5">
          {shown.map((t) => (
            <li key={t.id} className="group flex items-center gap-2.5 rounded-lg px-1 py-1">
              <input type="checkbox" checked={t.done} onChange={() => toggleTask(t.id)} aria-label={t.text} className="h-4 w-4 accent-[#7d9a6b]" />
              <span className={cn('min-w-0 flex-1 text-sm', t.done && 'text-[#a79e8e] line-through')}>{t.text}</span>
              <button type="button" onClick={() => removeTask(t.id)} aria-label={`Delete ${t.text}`} className="opacity-60 hover:opacity-100 md:opacity-0 md:group-hover:opacity-70">
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {tasks.some((t) => t.done) && (
        <button type="button" onClick={clearDone} className="mt-2 text-[12px] text-[#a79e8e] hover:text-[#f3ecdc]">
          Clear completed
        </button>
      )}
    </div>
  );
}

function TodayStats() {
  const stats = useFocus((s) => s.stats);
  const today = stats[dayKey()] ?? { minutes: 0, sessions: 0 };
  const week = Object.entries(stats)
    .filter(([k]) => Date.now() - new Date(k).getTime() < 7 * 86_400_000)
    .reduce((a, [, v]) => a + v.minutes, 0);
  return (
    <dl className="grid grid-cols-3 gap-3 text-center">
      <div>
        <dt className="text-[11px] uppercase tracking-[0.12em] text-dim">Today</dt>
        <dd className="font-display text-xl">{formatDuration(today.minutes * 60)}</dd>
      </div>
      <div>
        <dt className="text-[11px] uppercase tracking-[0.12em] text-dim">Sessions</dt>
        <dd className="font-display text-xl">{today.sessions}</dd>
      </div>
      <div>
        <dt className="text-[11px] uppercase tracking-[0.12em] text-dim">7 days</dt>
        <dd className="font-display text-xl">{formatDuration(week * 60)}</dd>
      </div>
    </dl>
  );
}

function FocusSettings() {
  const config = useFocus((s) => s.config);
  const setConfig = useFocus((s) => s.setConfig);
  const field = (key: 'work' | 'short' | 'long' | 'rounds', label: string, max: number) => (
    <label className="flex flex-col gap-1 text-[12px] text-dim">
      {label}
      <input
        type="number"
        min={1}
        max={max}
        value={config[key]}
        onChange={(e) => {
          const v = Math.max(1, Math.min(max, Math.round(Number(e.target.value) || 1)));
          setConfig({ [key]: v });
        }}
        className="h-9 w-full rounded-xl px-3 text-sm text-[#f3ecdc] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d6a256]"
        style={{ background: 'rgb(255 255 255 / 0.08)' }}
      />
    </label>
  );
  return (
    <div className="grid grid-cols-4 gap-2">
      {field('work', 'Focus min', 180)}
      {field('short', 'Break', 60)}
      {field('long', 'Long', 90)}
      {field('rounds', 'Rounds', 12)}
      <label className="col-span-4 mt-1 flex items-center gap-2 text-[13px] text-dim">
        <input type="checkbox" checked={config.autoStart} onChange={(e) => setConfig({ autoStart: e.target.checked })} className="accent-[#7d9a6b]" />
        Start the next phase automatically
      </label>
      <label className="col-span-4 flex items-center gap-2 text-[13px] text-dim">
        <input type="checkbox" checked={config.chime} onChange={(e) => setConfig({ chime: e.target.checked })} className="accent-[#7d9a6b]" />
        Chime between phases
      </label>
    </div>
  );
}

// ─── Focus mode ────────────────────────────────────────────────────────────

export function FocusOverlay({ visible }: { visible: boolean }) {
  const [settings, setSettings] = useState(false);
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-start p-4 pt-24 md:p-8 md:pt-28">
      <div className={cn(card, 'pointer-events-auto w-full max-w-sm transition-opacity duration-500', !visible && 'opacity-80')}>
        <FocusTimerWidget large />
        <div className={cn('mt-5 grid transition-all duration-500', visible ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
          <div className="overflow-hidden">
            <div className="border-t border-white/10 pt-4">
              <TaskList />
            </div>
            <div className="mt-4 border-t border-white/10 pt-4">
              <TodayStats />
            </div>
            <button type="button" onClick={() => setSettings((s) => !s)} aria-expanded={settings} className="mt-4 text-[12.5px] text-dim hover:text-[#f3ecdc]">
              {settings ? 'Hide timer settings' : 'Timer settings'}
            </button>
            {settings && (
              <div className="mt-3">
                <FocusSettings />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Sleep mode ────────────────────────────────────────────────────────────

export function SleepOverlay({ visible }: { visible: boolean }) {
  const now = useNow(1000);
  const clock24 = useSettings((s) => s.clock24h);
  const active = useSleep((s) => !!s.endsAt);
  const time = new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: !clock24 });
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 p-6">
      <p className="on-stage font-display text-7xl font-light tabular-nums opacity-80 md:text-9xl" style={{ textShadow: '0 2px 30px rgb(0 0 0 / 0.5)' }}>
        {time}
      </p>
      {(!active || visible) && (
        <div className={cn(card, 'pointer-events-auto w-full max-w-sm transition-opacity duration-500', !visible && active && 'opacity-0')}>
          <SleepTimerControls />
        </div>
      )}
    </div>
  );
}

// ─── Journey mode ──────────────────────────────────────────────────────────

export function currentStage(stages: JourneyStage[], progress: number): JourneyStage | undefined {
  let cur = stages[0];
  for (const s of stages) if (progress >= s.at) cur = s;
  return cur;
}

const VEHICLE_WORD = { train: 'train ride', car: 'drive', plane: 'flight', boat: 'boat trip' } as const;

export function JourneyOverlay({ scene, visible }: { scene: SceneDefinition; visible: boolean }) {
  const journey = usePlayer((s) => s.journey);
  const { startJourney, stopJourney } = usePlayer.getState();
  const [minutes, setMinutes] = useState(String(journey.minutes));
  const [showRemaining, setShowRemaining] = useState(true);
  if (!scene.journey) return null;
  const total = journey.minutes * 60;
  const progress = total ? journey.elapsed / total : 0;
  const stage = currentStage(scene.journey.stages, progress);
  if (!journey.active) {
    return (
      <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
        <div className={cn(card, 'pointer-events-auto w-full max-w-sm')}>
          <h2 className="font-display text-2xl">Plan a {VEHICLE_WORD[scene.journey.vehicle]}</h2>
          <p className="mt-1 text-sm text-dim">The scenery changes as you go: {scene.journey.stages.map((s) => s.label.toLowerCase()).join(', then ')}.</p>
          <div className="mt-4">
            <Segmented
              label="Journey length"
              value={minutes}
              onChange={setMinutes}
              options={['15', '30', '60', '120'].map((m) => ({ value: m, label: Number(m) >= 60 ? `${Number(m) / 60}h` : `${m}m` }))}
            />
          </div>
          <Button variant="primary" className="mt-4 w-full" onClick={() => startJourney(Number(minutes))}>
            Depart
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className={cn('pointer-events-none absolute inset-x-0 z-10 px-4 transition-all duration-500 md:px-8', visible ? 'bottom-28' : 'bottom-6')}>
      <div className="on-stage pointer-events-auto mx-auto max-w-3xl">
        <div className="mb-2 flex items-end justify-between gap-3 text-[13px]">
          <span className="font-display text-lg">{stage?.label}</span>
          <button type="button" className="tabular-nums text-dim hover:text-[#f3ecdc]" onClick={() => setShowRemaining((v) => !v)} aria-label="Toggle elapsed or remaining time">
            {showRemaining ? `${formatClock((total - journey.elapsed) * 1000)} to go` : `${formatClock(journey.elapsed * 1000)} travelled`}
          </button>
        </div>
        <div className="relative h-1.5 rounded-full bg-white/15" role="progressbar" aria-label="Journey progress" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-[#f3ecdc]" style={{ width: `${progress * 100}%` }} />
          {scene.journey.stages.slice(1).map((s) => (
            <span key={s.at} className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-white/50" style={{ left: `${s.at * 100}%` }} title={s.label} />
          ))}
        </div>
        {visible && (
          <div className="mt-2 flex justify-end">
            <button type="button" onClick={stopJourney} className="text-[12.5px] text-dim hover:text-[#f3ecdc]">
              End journey
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Desk mode ─────────────────────────────────────────────────────────────

function DeskWidget({ id, label, children }: { id: WidgetId; label: string; children: ReactNode }) {
  const pos = useDesk((s) => s.widgets[id]);
  const move = useDesk((s) => s.move);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  if (!pos.visible) return null;

  const onDown = (e: RPointerEvent) => {
    if ((e.target as HTMLElement).closest('button,input,a,label')) return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    el.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent) => {
    if (!drag.current) return;
    move(id, (e.clientX - drag.current.dx) / window.innerWidth, (e.clientY - drag.current.dy) / window.innerHeight);
  };
  const onUp = () => (drag.current = null);
  const onKey = (e: RKeyboardEvent) => {
    if (e.target !== ref.current) return;
    const step = e.shiftKey ? 0.05 : 0.01;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (d) {
      e.preventDefault();
      e.stopPropagation();
      move(id, pos.x + d[0]!, pos.y + d[1]!);
    }
  };
  return (
    <div
      ref={ref}
      role="group"
      tabIndex={0}
      aria-label={`${label} widget. Drag, or use arrow keys to move.`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onKeyDown={onKey}
      className={cn(card, 'pointer-events-auto absolute max-w-[min(90vw,340px)] cursor-grab touch-none select-none active:cursor-grabbing')}
      style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%` }}
    >
      {children}
    </div>
  );
}

export function DeskOverlay({ visible }: { visible: boolean }) {
  const now = useNow(1000);
  const name = useSettings((s) => s.greetingName);
  const clock24 = useSettings((s) => s.clock24h);
  const widgets = useDesk((s) => s.widgets);
  const { toggle, reset } = useDesk.getState();
  const [menu, setMenu] = useState(false);
  const d = new Date(now);
  useEffect(() => {
    if (!visible) setMenu(false);
  }, [visible]);
  const labels: Record<WidgetId, string> = { clock: 'Clock', greeting: 'Greeting', timer: 'Focus timer', tasks: 'Tasks' };
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <DeskWidget id="clock" label="Clock">
        <p className="font-display text-6xl tabular-nums leading-none">{d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: !clock24 })}</p>
        <p className="mt-2 text-sm text-dim">{d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      </DeskWidget>
      <DeskWidget id="greeting" label="Greeting">
        <p className="font-display text-3xl">
          {timeOfDayGreeting(d)}
          {name ? `, ${name}` : ''}.
        </p>
      </DeskWidget>
      <DeskWidget id="timer" label="Focus timer">
        <FocusTimerWidget />
      </DeskWidget>
      <DeskWidget id="tasks" label="Tasks">
        <p className="mb-2 text-[12px] uppercase tracking-[0.16em] text-dim">Tasks</p>
        <TaskList max={8} />
      </DeskWidget>
      {visible && (
        <div className="on-stage pointer-events-auto absolute bottom-28 left-4 md:left-8">
          <button type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu} className="stage-glass inline-flex h-9 items-center gap-2 rounded-full px-3 text-[13px]">
            <LayoutGrid size={14} /> Widgets
          </button>
          {menu && (
            <div className="stage-glass absolute bottom-11 left-0 flex w-52 flex-col rounded-2xl p-2">
              {(Object.keys(labels) as WidgetId[]).map((w) => (
                <button key={w} type="button" onClick={() => toggle(w)} className="flex items-center justify-between rounded-xl px-3 py-2 text-sm hover:bg-white/10" aria-pressed={widgets[w].visible}>
                  {labels[w]} {widgets[w].visible ? <Eye size={14} /> : <EyeOff size={14} className="opacity-50" />}
                </button>
              ))}
              <button type="button" onClick={reset} className="mt-1 rounded-xl px-3 py-2 text-left text-[12.5px] text-dim hover:bg-white/10">
                Reset layout
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
