#!/usr/bin/env node
/**
 * Renders WindowEscape's original media from its own procedural engine:
 *   - a 640×360 WebP thumbnail for every built-in scene  -> public/thumbs/<id>.webp
 *   - seamless video loops for the starter scenes         -> public/media/scenes/<id>/
 *     (background layers only; weather, glass and window frame stay live on top)
 * Then writes sizes and SHA-256 hashes to src/data/media-index.json, which the
 * download manager verifies against.
 *
 * Usage: node scripts/render-media.mjs [--thumbs] [--videos] [--only <sceneId>]
 * Needs ffmpeg with libvpx-vp9 and libx264 on PATH, and Playwright's Chromium.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const doThumbs = args.includes('--thumbs') || !args.includes('--videos');
const doVideos = args.includes('--videos') || !args.includes('--thumbs');

/** Starter scenes that ship with pre-rendered loops, and how they're rendered. */
const LOOPS = [
  { id: 'rainy-train-journey', seconds: 20 },
  { id: 'forest-cabin', seconds: 20 },
  { id: 'midnight-tokyo', seconds: 20 },
  { id: 'ocean-retreat', seconds: 20 },
];
const FPS = 24;
const RENDER = { w: 1280, h: 720 };
const OUTPUTS = [
  { quality: '720p', h: 720, webmCrf: 36, x264Crf: 26, level: '3.1', codec: 'avc1.4d401f' },
  { quality: '480p', h: 480, webmCrf: 38, x264Crf: 27, level: '3.0', codec: 'avc1.4d401e' },
];

const indexPath = join(root, 'src/data/media-index.json');
const index = existsSync(indexPath) ? JSON.parse(await readFile(indexPath, 'utf8')) : {};

const sha256 = async (p) => createHash('sha256').update(await readFile(p)).digest('hex');

function run(cmd, argv, input) {
  return new Promise((resolvePromise, reject) => {
    const p = spawn(cmd, argv, { stdio: [input ? 'pipe' : 'ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolvePromise() : reject(new Error(`${cmd} exited ${code}\n${err.slice(-2000)}`))));
    if (input) input(p.stdin);
  });
}

const server = await createServer({ root, logLevel: 'error', server: { port: 5199, strictPort: false, hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls?.local[0] ?? 'http://localhost:5199/';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: RENDER.w, height: RENDER.h } });
page.on('pageerror', (e) => console.error('page error:', e.message));

try {
  await page.goto(new URL('render.html', base).href);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  const scenes = (await page.evaluate(() => window.__scenes())).filter((s) => !only || s.id === only);

  if (doThumbs) {
    await mkdir(join(root, 'public/thumbs'), { recursive: true });
    for (const s of scenes) {
      const dataUrl = await page.evaluate((id) => {
        window.__render({ sceneId: id, w: 640, h: 360, t: 7, loopSec: 3600, layers: 'all', weather: true });
        return document.getElementById('c').toDataURL('image/webp', 0.82);
      }, s.id);
      const file = join(root, 'public/thumbs', `${s.id}.webp`);
      await writeFile(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
      index[s.id] = { ...(index[s.id] ?? {}), thumbnail: `/thumbs/${s.id}.webp` };
      console.log(`thumb  ${s.id}`);
    }
  }

  if (doVideos) {
    for (const loop of LOOPS.filter((l) => !only || l.id === only)) {
      const s = scenes.find((x) => x.id === loop.id);
      if (!s) continue;
      const dir = join(root, 'public/media/scenes', loop.id);
      const tmp = join(tmpdir(), 'windowescape-render', loop.id);
      await rm(tmp, { recursive: true, force: true });
      await mkdir(tmp, { recursive: true });
      await mkdir(dir, { recursive: true });
      const master = join(tmp, 'master.mkv');
      const frames = loop.seconds * FPS;
      const started = Date.now();

      // Render frames in the browser and pipe them to a near-lossless master.
      await run(
        'ffmpeg',
        ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '8', '-pix_fmt', 'yuv444p', master],
        async (stdin) => {
          for (let i = 0; i < frames; i++) {
            const dataUrl = await page.evaluate(
              ({ id, t, loopSec, w, h }) => {
                window.__render({ sceneId: id, w, h, t, loopSec, layers: 'background' });
                return document.getElementById('c').toDataURL('image/jpeg', 0.96);
              },
              { id: loop.id, t: i / FPS, loopSec: loop.seconds, ...RENDER },
            );
            if (!stdin.write(Buffer.from(dataUrl.split(',')[1], 'base64'))) await new Promise((r) => stdin.once('drain', r));
            if (i % 48 === 0) process.stdout.write(`\rframes ${loop.id} ${i}/${frames}`);
          }
          stdin.end();
        },
      );
      process.stdout.write(`\rframes ${loop.id} ${frames}/${frames} in ${((Date.now() - started) / 1000).toFixed(0)}s\n`);

      const sources = [];
      for (const o of OUTPUTS) {
        const scale = `scale=-2:${o.h}:flags=lanczos`;
        const webm = join(dir, `${o.quality}.webm`);
        const mp4 = join(dir, `${o.quality}.mp4`);
        await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', master, '-vf', scale, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(o.webmCrf), '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', 'yuv420p', '-g', String(FPS * 4), '-an', webm]);
        await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', master, '-vf', scale, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(o.x264Crf), '-profile:v', 'main', '-level', o.level, '-pix_fmt', 'yuv420p', '-g', String(FPS * 4), '-movflags', '+faststart', '-an', mp4]);
        for (const [file, type] of [
          [webm, 'video/webm; codecs="vp9"'],
          [mp4, `video/mp4; codecs="${o.codec}"`],
        ]) {
          sources.push({
            quality: o.quality,
            src: `/media/scenes/${loop.id}/${file.split('/').pop()}`,
            type,
            bytes: (await stat(file)).size,
            sha256: await sha256(file),
          });
        }
      }
      index[loop.id] = { ...(index[loop.id] ?? {}), video: [{ time: s.time, durationSec: loop.seconds, sources }] };
      const total = sources.reduce((a, x) => a + x.bytes, 0);
      console.log(`video  ${loop.id}: ${sources.length} files, ${(total / 1024 / 1024).toFixed(1)} MB`);
      await rm(tmp, { recursive: true, force: true });
    }
  }

  const sorted = Object.fromEntries(Object.keys(index).sort().map((k) => [k, index[k]]));
  await writeFile(indexPath, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`wrote ${indexPath}`);
} finally {
  await browser.close();
  await server.close();
}
