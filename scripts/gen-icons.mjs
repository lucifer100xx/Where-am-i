#!/usr/bin/env node
/** Rasterises public/favicon.svg into the PWA icons listed in vite.config.ts. */
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(import.meta.url)('playwright');
const svg = await readFile(join(root, 'public/favicon.svg'), 'utf8');
const out = join(root, 'public/icons');
await mkdir(out, { recursive: true });

// Regular icons keep the rounded tile; the maskable one fills the square and
// keeps the window inside the 80% safe zone.
const ICONS = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
];

const browser = await chromium.launch();
try {
  for (const i of ICONS) {
    const page = await browser.newPage({ viewport: { width: i.size, height: i.size } });
    const inner = i.maskable ? `<div style="position:absolute;inset:14%">${svg}</div>` : svg;
    await page.setContent(
      `<html><body style="margin:0;width:${i.size}px;height:${i.size}px;position:relative;background:${i.maskable ? '#0e0d0c' : 'transparent'}">
         <style>svg{width:100%;height:100%;display:block}</style>${inner}</body></html>`,
    );
    await page.screenshot({ path: join(out, i.file), omitBackground: !i.maskable });
    await page.close();
    console.log(`icon ${i.file}`);
  }
} finally {
  await browser.close();
}
