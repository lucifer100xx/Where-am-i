# Progress

Last updated: 2026-12-18

## Status

Phases 0–6 are done and verified: typecheck, production build, 65 unit tests and 24 end-to-end tests (desktop and mobile) pass. Phase 7 is written up as a platform plan in [docs/ROADMAP.md](docs/ROADMAP.md); nothing native is built or claimed.

## Completed

- **Foundation:** Vite + React 19 + TypeScript (strict), Tailwind 4, Zustand stores persisted to IndexedDB, routing with lazy-loaded pages.
- **Library:** 20 original scenes (12 classic, 8 Explore Bengal). Each has metadata for tracks, defaults, supported times and weather, journeys and licence. The UI only shows the controls a scene declares.
- **Visual engine:** Canvas 2D procedural painter with seamless periodic animation. Live rain, snow, fog, glass condensation, dust and opt-in lightning. Brightness and warmth overlays, crossfades, Eco/Balanced/Cinematic profiles. Rendering pauses when the tab is hidden.
- **Sound engine:** 14 tracks synthesized in a worker. Equal-power crossfaded loops, mixer, presets, master and mute, sleep fade, thunder tied to lightning, user-gesture unlock.
- **Player:** play/pause, prev/next, fullscreen, auto-hide, hard hide, panels (sound, atmosphere, timers, quality and offline), favorite, download, keyboard shortcuts (ignored while typing).
- **Modes:** Escape, Focus (wall-clock pomodoro, tasks, stats), Sleep (countdown, dimming, fade, stop), Journey (progress drives scenery and time of day), Desk (draggable, keyboard-movable widgets).
- **Offline:** installable PWA with a precached app shell. Per-scene downloads use 1 MiB range requests and are resumable. Each file is SHA-256 verified before it counts as downloaded, then stored in Cache Storage. Startup re-checks the cache. Quota checks, storage view, persistence request, clear cache.
- **Media:** `scripts/render-media.mjs` renders thumbnails (all scenes) and VP9 and H.264 loops at 480p and 720p (4 starter scenes, 6.3 MB total) from the engine itself, and writes sizes and hashes to `src/data/media-index.json`. `scripts/gen-icons.mjs` makes the PWA icons.
- **Customization:** scene builder (your image or video, up to 4 audio files, effects, tone, thumbnail). Files are validated by decoding them and stored only in IndexedDB. Config export/import, edit and delete with blob cleanup. Collection page, settings, preferences backup with zod validation.
- **Docs:** README (install, test, deploy), `public/media/ATTRIBUTION.md` (every asset is original; fonts are OFL), `docs/ROADMAP.md` (Capacitor and Tauri plan).
- **Tests:** Vitest covers DSP loops and determinism, pomodoro, download manager (fake server and cache), manifest and media hashes, backup schemas and utilities. Playwright covers explore, player, shortcuts, auto-hide, mixer, focus timer, journey, offline playback, builder, settings, mobile sheets, and axe WCAG A/AA scans.

## Problems found and fixed during verification

- An infinite render loop on load: a Zustand selector returned a new array on every render (`StatusPill`).
- Quick repeated ←/→ presses stepped from a stale scene.
- Escape did nothing while typing in a panel's field.
- The Explore hero was blank on phones (thumbnail collapsed to zero height).
- Mode tabs were unreadable over a bright sun.
- Player controls showed through mobile bottom sheets.
- Scene-file import demanded all 14 track levels.
- The render script broke when the dev server hot-reloaded mid-render.
- The reduced-motion description overstated what it does.

## Decisions

- **All visuals and audio are original and generated locally.** No stock footage, no external URLs, so nothing can break or need a licence. Video loops are pre-rendered from the same engine; weather and window frame stay live on top, so time and weather controls stay honest.
- **Video loops only exist for one time of day.** Other times switch to the live render, and the UI says so.
- **Downloads use Cache Storage plus blob URLs,** not service worker interception of `/media/`, so playback works with or without the worker.
- **Lightning is off until allowed in Settings,** and always off under reduced motion.
- **Scene media stays local:** exported scene configs never contain it.

## Remaining work

- Phase 7 build-out: Capacitor (Android) and Tauri (Windows) shells, following docs/ROADMAP.md. Live wallpaper and background audio are not implemented and must not be claimed until built and tested on device.
- Optional: 1080p loops, more video-backed scenes, Firefox and Safari e2e runs (only Chromium is tested here).
- Possible: a vendor chunk split. The main bundle is 351 kB (113 kB gzip).
