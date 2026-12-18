# WindowEscape

*Your window to somewhere else.* Cinematic virtual windows, ambient sound, weather, journeys and focus tools, all running in your browser. No accounts, no tracking, no uploads.

## Run it

Needs Node 20+.

```bash
npm install
npm run dev          # http://localhost:5173
```

## Check it

```bash
npm run typecheck
npm test             # unit tests (Vitest)
npm run test:e2e     # end-to-end (Playwright, builds and serves the app)
```

## Build and deploy

```bash
npm run build        # outputs dist/
npm run preview      # serve dist/ locally on :4173
```

`dist/` is a static site: deploy it to any static host (Netlify, Cloudflare Pages, GitHub Pages, nginx). Two requirements:

- Serve `index.html` for unknown paths (SPA fallback), so `/play/…` links work.
- Keep HTTP range requests enabled for `/media/` (most hosts do), so downloads can resume.

## Media

All scenes are drawn by the app's own engine and all sound is synthesized on the device. To regenerate thumbnails and the starter video loops (needs ffmpeg with libvpx-vp9 and libx264):

```bash
npm run media:render   # or: node scripts/render-media.mjs --thumbs | --videos | --only <sceneId>
npm run media:icons
```

## Layout

- `src/engine/visual` – procedural scenes and weather
- `src/engine/audio` – sound synthesis and mixer
- `src/offline` – downloads and the service worker
- `src/features` – pages (explore, player, modes, collection, builder, settings)
- `src/store` – persisted state

Progress, decisions and remaining work are in [PROGRESS.md](PROGRESS.md). Media sources are in [public/media/ATTRIBUTION.md](public/media/ATTRIBUTION.md), and the Android and Windows plan is in [docs/ROADMAP.md](docs/ROADMAP.md).
