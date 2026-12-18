# Media attribution

Every visual and sound in WindowEscape is original and made for this project.

| Media | Source | Licence |
| --- | --- | --- |
| Scene artwork (all 20 scenes) | Procedural painter in `src/engine/visual` | MIT |
| Video loops (`scenes/*/480p|720p.webm|mp4`) | Rendered from the same painter by `scripts/render-media.mjs`, encoded with ffmpeg (libvpx-vp9, libx264) | MIT |
| Thumbnails (`/thumbs/*.webp`) | Rendered by `scripts/render-media.mjs` | MIT |
| Ambient sounds (14 tracks) | Synthesized on the device by `src/engine/audio/dsp` | MIT |
| App icons | Drawn from `public/favicon.svg` by `scripts/gen-icons.mjs` | MIT |
| Fonts | Fraunces and Instrument Sans via `@fontsource-variable` | SIL Open Font License 1.1 |

No third-party footage, photos, recordings or remote URLs are used. Sizes and SHA-256 hashes of every video file are listed in `src/data/media-index.json`, and downloads are verified against them.

Files you import in the scene builder stay in your browser's storage. They are never uploaded, and they aren't covered by this file.
