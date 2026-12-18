import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Download, HardDrive, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useSettings, DEFAULT_SETTINGS, type MotionPref, type ThemePref } from '@/store/settings';
import { useLibrary } from '@/store/library';
import { useAllScenes, getScene } from '@/data/registry';
import type { PerformancePreference, QualityPreference } from '@/data/types';
import { PROFILE_LABELS, resolveProfile } from '@/engine/visual/profiles';
import { useDownloads, clearMediaCache, refreshStorage, removeDownload, requestPersistence, MEDIA_CACHE, THUMB_CACHE } from '@/offline/downloads';
import { allBlobs, clearDatabase } from '@/lib/idb';
import { BACKUP_KIND, backupSchema, downloadJson, parseJson, type Backup } from '@/lib/backup';
import { Button, ConfirmButton, Segmented, Slider, Toggle } from '@/components/ui';
import { formatBytes } from '@/lib/format';
import { toast } from '@/store/toast';

export const SHORTCUTS: { keys: string[]; action: string }[] = [
  { keys: ['Space'], action: 'Play or pause' },
  { keys: ['F'], action: 'Toggle fullscreen' },
  { keys: ['M'], action: 'Mute or unmute' },
  { keys: ['H'], action: 'Hide or show controls' },
  { keys: ['←', '→'], action: 'Previous or next scene' },
  { keys: ['Esc'], action: 'Close a panel, show controls, then leave the player' },
];

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 border-t border-line py-8 first:border-t-0 first:pt-2">
      <div className="grid gap-6 md:grid-cols-[240px_1fr] md:gap-10">
        <div>
          <h2 id={`${id}-h`} className="font-display text-xl">
            {title}
          </h2>
          {intro && <p className="mt-1 text-[13px] leading-relaxed text-mute">{intro}</p>}
        </div>
        <div className="min-w-0 space-y-4">{children}</div>
      </div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-sm text-text">{label}</p>
        {hint && <p className="mt-0.5 text-[13px] leading-snug text-mute">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function StorageSection() {
  const storage = useDownloads((s) => s.storage);
  const items = useDownloads((s) => s.items);
  const [customBytes, setCustomBytes] = useState<number | null>(null);
  const downloads = Object.values(items).filter((d) => d.status !== 'none');

  useEffect(() => {
    void refreshStorage();
    void allBlobs()
      .then((b) => setCustomBytes(b.reduce((s, x) => s + x.size, 0)))
      .catch(() => setCustomBytes(null));
  }, [items]);

  const pct = storage.quota > 0 ? Math.min(100, (storage.usage / storage.quota) * 100) : 0;

  return (
    <Section id="storage" title="Offline storage" intro="Downloaded scenes and your imported media live in this browser only. Nothing is uploaded.">
      {storage.supported ? (
        <div>
          <div className="flex items-baseline justify-between text-sm">
            <span>
              {formatBytes(storage.usage)} used <span className="text-mute">of about {formatBytes(storage.quota)} available</span>
            </span>
            <span className="text-[13px] text-mute">{pct.toFixed(pct < 1 ? 2 : 0)}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Storage used" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-amber" style={{ width: `${Math.max(pct, 0.5)}%` }} />
          </div>
          {customBytes !== null && <p className="mt-2 text-[13px] text-mute">Your imported media: {formatBytes(customBytes)}</p>}
        </div>
      ) : (
        <p className="text-sm text-mute">This browser doesn't report storage usage.</p>
      )}

      <Row
        label="Keep downloads safe"
        hint={
          storage.persisted
            ? 'Granted. The browser won’t clear your downloads to free up space.'
            : 'Ask the browser not to evict downloads when space runs low. Some browsers decide this on their own.'
        }
      >
        {storage.persisted ? (
          <span className="inline-flex items-center gap-1.5 text-[13px] text-moss">
            <ShieldCheck size={16} aria-hidden /> Protected
          </span>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            disabled={!storage.supported}
            onClick={async () => {
              const ok = await requestPersistence();
              toast(ok ? 'Downloads are now protected from eviction.' : 'The browser declined. Downloads still work, but may be cleared if space runs low.', ok ? 'success' : 'info');
            }}
          >
            Request
          </Button>
        )}
      </Row>

      <div>
        <p className="mb-2 text-sm">Downloaded scenes</p>
        {downloads.length === 0 ? (
          <p className="text-[13px] text-mute">Nothing downloaded yet. Scenes with video loops have a download button in the player.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {downloads.map((d) => (
              <li key={d.sceneId} className="flex items-center gap-3 px-4 py-3">
                <HardDrive size={16} className="shrink-0 text-mute" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{getScene(d.sceneId)?.title ?? d.sceneId}</p>
                  <p className="text-[12px] text-mute">
                    {d.status === 'complete' ? `${d.quality} · ${formatBytes(d.total)} · verified` : `${d.status} · ${formatBytes(d.received)} of ${formatBytes(d.total)}`}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => void removeDownload(d.sceneId)} aria-label={`Remove download of ${getScene(d.sceneId)?.title ?? d.sceneId}`}>
                  <Trash2 size={14} aria-hidden /> Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Row label="Clear media cache" hint={`Removes every downloaded scene and cached thumbnail (${MEDIA_CACHE}, ${THUMB_CACHE}). Settings, favorites and your own scenes stay.`}>
        <ConfirmButton
          confirmLabel="Yes, clear"
          onConfirm={async () => {
            await clearMediaCache();
            toast('Media cache cleared.', 'success');
          }}
        >
          Clear cache
        </ConfirmButton>
      </Row>
    </Section>
  );
}

function DataSection() {
  const fileRef = useRef<HTMLInputElement>(null);
  const settings = useSettings();
  const lib = useLibrary();

  const exportData = () => {
    const { set: _set, reset: _reset, ...prefs } = useSettings.getState();
    const { favorites, soundPresets, scenePresets } = useLibrary.getState();
    const data: Backup = { kind: BACKUP_KIND, version: 1, exportedAt: Date.now(), settings: prefs, library: { favorites, soundPresets, scenePresets } };
    downloadJson(data, `windowescape-preferences-${new Date().toISOString().slice(0, 10)}.json`);
  };

  const importData = async (file: File) => {
    if (file.size > 2_000_000) {
      toast('That file is too large to be a WindowEscape preferences export.', 'error');
      return;
    }
    try {
      const data = parseJson(await file.text(), backupSchema, 'WindowEscape preferences file');
      const s = { ...data.settings };
      if (s.defaultSceneId && !getScene(s.defaultSceneId)) delete s.defaultSceneId;
      settings.set(s);
      lib.importData(data.library);
      toast(`Imported settings, ${data.library.favorites.length} favorites and ${data.library.soundPresets.length + data.library.scenePresets.length} presets.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error');
    }
  };

  return (
    <Section id="data" title="Your data" intro="Back up preferences, favorites and presets to a file, or move them to another device. Media files are never included.">
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={exportData}>
          <Download size={16} aria-hidden /> Export preferences
        </Button>
        <Button variant="ghost" onClick={() => fileRef.current?.click()}>
          <Upload size={16} aria-hidden /> Import preferences
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose a preferences file to import"
          data-testid="import-preferences"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void importData(f);
          }}
        />
      </div>
      <Row label="Reset settings" hint="Puts every setting on this page back to its default. Favorites, presets and scenes stay.">
        <ConfirmButton
          confirmLabel="Yes, reset"
          onConfirm={() => {
            settings.reset();
            toast('Settings reset.', 'success');
          }}
        >
          Reset
        </ConfirmButton>
      </Row>
      <Row label="Erase all local data" hint="Deletes settings, favorites, history, presets, downloads and every scene you built, including imported media. This can’t be undone.">
        <ConfirmButton
          confirmLabel="Erase everything"
          onConfirm={async () => {
            await clearMediaCache().catch(() => undefined);
            await clearDatabase();
            window.location.assign('/');
          }}
        >
          Erase…
        </ConfirmButton>
      </Row>
    </Section>
  );
}

export function SettingsPage() {
  const s = useSettings();
  const scenes = useAllScenes();
  const { hash } = useLocation();
  const effective = resolveProfile(s.performance);

  useEffect(() => {
    if (!hash) return;
    const el = document.getElementById(hash.slice(1));
    el?.scrollIntoView({ block: 'start' });
  }, [hash]);

  return (
    <div className="mx-auto max-w-[1100px]">
      <h1 className="font-display text-4xl md:text-5xl">Settings</h1>
      <p className="mt-2 max-w-xl text-sm text-mute">Everything here is stored on this device. WindowEscape has no accounts and sends nothing anywhere.</p>

      <div className="mt-8">
        <Section id="appearance" title="Appearance">
          <Row label="Theme" hint="The player always stays dark so the scene stays the focus.">
            <Segmented<ThemePref>
              label="Theme"
              value={s.theme}
              onChange={(theme) => s.set({ theme })}
              options={[
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
                { value: 'system', label: 'System' },
              ]}
            />
          </Row>
        </Section>

        <Section id="playback" title="Playback" intro="How scenes start and look by default.">
          <Row label="Default scene" hint="Opens when you press play without choosing a scene.">
            <select
              aria-label="Default scene"
              value={s.defaultSceneId}
              onChange={(e) => s.set({ defaultSceneId: e.target.value })}
              className="h-10 max-w-[260px] rounded-full border border-line-strong bg-surface px-4 text-sm text-text"
            >
              {scenes.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.title}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Performance" hint={s.performance === 'auto' ? `Auto picked ${PROFILE_LABELS[effective].label} for this device. ${PROFILE_LABELS[effective].hint}` : PROFILE_LABELS[effective].hint}>
            <Segmented<PerformancePreference>
              label="Performance profile"
              value={s.performance}
              onChange={(performance) => s.set({ performance })}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'eco', label: 'Eco' },
                { value: 'balanced', label: 'Balanced' },
                { value: 'cinematic', label: 'Cinematic' },
              ]}
            />
          </Row>
          <Row label="Video quality" hint="For scenes with pre-rendered loops. Auto follows the performance profile. Every other scene renders live.">
            <Segmented<QualityPreference>
              label="Default video quality"
              value={s.quality}
              onChange={(quality) => s.set({ quality })}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: '480p', label: '480p' },
                { value: '720p', label: '720p' },
              ]}
            />
          </Row>
          <Row label="When switching scenes" hint="Load the new scene’s own sound mix, or keep the one you have.">
            <Segmented<'scene' | 'keep'>
              label="Mix on scene switch"
              value={s.mixOnSwitch}
              onChange={(mixOnSwitch) => s.set({ mixOnSwitch })}
              options={[
                { value: 'scene', label: 'Scene mix' },
                { value: 'keep', label: 'Keep mine' },
              ]}
            />
          </Row>
          <Slider label="Starting volume" value={s.defaultMaster} onChange={(defaultMaster) => s.set({ defaultMaster })} />
          <Slider
            label="Hide controls after"
            min={0}
            max={10}
            step={1}
            value={s.autoHideSec}
            onChange={(autoHideSec) => s.set({ autoHideSec })}
            format={(v) => (v === 0 ? 'Never' : `${v}s`)}
          />
          <Toggle label="Keep the screen awake" hint="While a scene plays, where the browser supports it." checked={s.keepAwake} onChange={(keepAwake) => s.set({ keepAwake })} />
        </Section>

        <Section id="accessibility" title="Accessibility" intro="Motion and flashing effects.">
          <Row label="Motion" hint="Reduced motion slows rain, scenery and drifting effects to about a third, removes crossfades, and turns lightning off.">
            <Segmented<MotionPref>
              label="Motion"
              value={s.motion}
              onChange={(motion) => s.set({ motion })}
              options={[
                { value: 'system', label: 'System' },
                { value: 'reduce', label: 'Reduce' },
                { value: 'full', label: 'Full' },
              ]}
            />
          </Row>
          <div className="rounded-xl border border-line p-4">
            <Toggle
              label="Allow lightning flashes"
              hint="Storm scenes can flash brightly. Leave this off if you are sensitive to flashing light. Thunder sounds still play when it’s off; reduced motion always disables flashes."
              checked={s.allowLightning}
              onChange={(allowLightning) => s.set({ allowLightning })}
            />
          </div>
        </Section>

        <Section id="desk" title="Desk and clock">
          <Row label="Your name" hint="Used only in the Desk greeting. Stays on this device.">
            <input
              aria-label="Your name"
              value={s.greetingName}
              maxLength={60}
              onChange={(e) => s.set({ greetingName: e.target.value })}
              placeholder="Optional"
              className="h-10 w-[220px] rounded-full border border-line-strong bg-surface px-4 text-sm text-text placeholder:text-mute"
            />
          </Row>
          <Toggle label="24-hour clock" checked={s.clock24h} onChange={(clock24h) => s.set({ clock24h })} />
        </Section>

        <Section id="shortcuts" title="Keyboard shortcuts" intro="Work in the player. They pause while you type in a field.">
          <Toggle label="Enable shortcuts" checked={s.shortcuts} onChange={(shortcuts) => s.set({ shortcuts })} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm" aria-label="Shortcut list">
            {SHORTCUTS.map((k) => (
              <div key={k.action} className="contents">
                <dt className="flex gap-1">
                  {k.keys.map((key) => (
                    <kbd key={key} className="min-w-7 rounded-md border border-line-strong bg-surface px-1.5 py-0.5 text-center font-sans text-[12px]">
                      {key}
                    </kbd>
                  ))}
                </dt>
                <dd className="text-dim">{k.action}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <StorageSection />
        <DataSection />

        <Section id="privacy" title="Privacy">
          <ul className="space-y-2 text-sm text-dim">
            <li>No accounts, no analytics, no tracking. The app makes no requests except for its own files.</li>
            <li>Files you import are stored in this browser’s IndexedDB and never leave the device.</li>
            <li>All scenes and sounds are generated on your device or shipped with the app. Attribution is in the media notes bundled with the source.</li>
          </ul>
          <p className="text-[12px] text-mute">Defaults: volume {Math.round(DEFAULT_SETTINGS.defaultMaster * 100)}%, lightning off, motion follows your system.</p>
        </Section>
      </div>
    </div>
  );
}
