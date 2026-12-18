# Platform plan (Phase 7)

Status: **plan only.** Nothing here is built. The web app makes no claim about native features, and the UI must not show them until each one is implemented and tested on a real device.

## Why the web app ports cleanly

- It's a static `dist/` with no backend, so both shells can load it from local files.
- Browser APIs sit behind a handful of modules:
  - `src/lib/platform.ts`: fullscreen, online state, media queries
  - `src/app/runtime.ts`: wake lock, Media Session
  - `src/offline/downloads.ts`: Cache Storage, storage quota
  - `src/features/builder/media.ts`: file decoding and quota checks

  A native build swaps implementations in these files, not across the UI.
- Audio and visuals are generated locally, so nothing needs a network connection or licence check.

## Android: Capacitor

1. Add `@capacitor/core` and `@capacitor/android`, set `webDir: 'dist'`, and serve from the default `https://localhost` scheme so IndexedDB and Cache Storage persist.
2. Skip service worker registration in the native build. The APK already contains the app shell. Gate `UpdatePrompt` on a `isNative()` check in `platform.ts`.
3. Downloads: keep Cache Storage at first (works in Android WebView). Move to `@capacitor/filesystem` only if eviction shows up in testing.
4. Keep the screen awake with `@capacitor-community/keep-awake` in place of the Wake Lock API.
5. Background audio needs a foreground service with a media notification. The Web Audio graph stops when the WebView is backgrounded, so this is a real native feature. Until it exists, the Android build must say that sound stops when the app is in the background.
6. **Live wallpaper is out of scope** for the Capacitor shell. It would need a separate native `WallpaperService` that re-implements the renderer (or plays the pre-rendered loops). Don't advertise it.
7. Safe areas are already handled (`pt-safe`, `pb-safe`, `viewport-fit=cover`). Check them on gesture-nav and notch devices.

## Windows: Tauri

1. Use Tauri 2 with `frontendDist: '../dist'` and a strict CSP: same-origin only, `blob:` for media and `worker-src 'self'`.
2. WebView2 supports Web Audio, IndexedDB, Cache Storage and module workers, so the core runs unchanged. Turn off the service worker, as on Android.
3. Native extras, each optional and each tested before it ships:
   - tray icon with play/pause and scene switching
   - global media keys
   - "always on top" compact player window
4. Wallpaper mode (rendering behind desktop icons) needs a WorkerW window hack and is fragile across Windows builds. Treat it as an experiment, not a feature, until proven.

## Verification before any native release

- Run the Playwright suite against the shell's WebView where possible, plus a manual checklist on device for audio unlock, offline launch, downloads, fullscreen, safe areas and resume after sleep.
- Profile Eco mode on a low-end Android phone. Target 30 fps and a stable heap over a 1-hour session.
- Listen for audio dropouts when the app goes to the background and comes back.
