#!/usr/bin/env node
/**
 * Draws the launcher icon from its source (src/glassIconsCore.js, launcherSvg) and writes:
 *   assets/icon-source.svg, assets/adaptive-icon-source.svg, assets/adaptive-icon-background.svg (the sources)
 *   assets/icon.png (1024, full-bleed), assets/adaptive-icon.png (1024, transparent foreground in the 66% safe zone),
 *   assets/adaptive-icon-background.png (1024 gradient), assets/splash.png (1024, the rounded glass tile)
 * and, with --preview <file.png>, a sheet of every tool's glass icon (light and dark) beside the launcher icon.
 * assets/notification-icon.png is left alone: it must stay a one-colour silhouette.
 *
 * Renders with Playwright's Chromium: `node scripts/render-icons.mjs` (set PLAYWRIGHT_BROWSERS_PATH, or
 * CHROMIUM_PATH to a chromium binary, if it is not found on its own).
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = await import(pathToFileURL(path.join(ROOT, 'src/glassIconsCore.js')).href);

async function loadChromium() {
  try { return (await import('playwright')).chromium; } catch { /* not in this project: try the global install */ }
  for (const dir of [process.env.PLAYWRIGHT_DIR, '/opt/node-tools/node_modules/', path.join(ROOT, 'node_modules/')].filter(Boolean)) {
    try { return createRequire(dir)('playwright').chromium; } catch { /* next */ }
  }
  throw new Error('Playwright is not installed. Run: npm i -D playwright (and point PLAYWRIGHT_BROWSERS_PATH at a Chromium).');
}

const chromium = await loadChromium();
let browser;
try { browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}); } catch {
  browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
}
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });

async function png(svg, file, { transparent = true, width = 1024 } = {}) {
  await page.setViewportSize({ width, height: 1024 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await page.locator('svg').first().screenshot({ path: file, omitBackground: transparent });
}

const out = (f) => path.join(ROOT, 'assets', f);
const sources = {
  'icon-source.svg': core.launcherSvg('icon', { size: 1024 }),
  'adaptive-icon-source.svg': core.launcherSvg('foreground', { size: 1024 }),
  'adaptive-icon-background.svg': core.launcherSvg('background', { size: 1024 }),
};
for (const [f, svg] of Object.entries(sources)) writeFileSync(out(f), svg + '\n');
await png(sources['icon-source.svg'], out('icon.png'), { transparent: false });
await png(sources['adaptive-icon-source.svg'], out('adaptive-icon.png'));
await png(sources['adaptive-icon-background.svg'], out('adaptive-icon-background.png'), { transparent: false });
await png(core.launcherSvg('tile', { size: 1024 }), out('splash.png'));

const at = process.argv.indexOf('--preview');
if (at > 0 && process.argv[at + 1]) {
  const keys = Object.keys(core.GLASS_TOOLS);
  const cell = (k, dark) => `<div class="c">${core.glassSvg(k, { dark, size: 96 })}<span>${k}</span></div>`;
  const big = (svg, label) => `<div class="c" style="width:230px">${svg}<span>${label}</span></div>`;
  const html = `<html><body style="margin:0;font:12px sans-serif">
    <div class="row" style="background:#f2f3f7">
      ${big(core.glassSvg('launcher', { size: 200 }), 'Launcher icon')}
      ${big(core.glassSvg('launcher', { size: 200, dark: true }), 'Launcher (dark tile)')}
      ${big(core.launcherSvg('icon', { size: 200 }).replace('<svg', '<svg style="border-radius:50%"'), 'Adaptive (round mask)')}
      ${keys.map((k) => cell(k, false)).join('')}
    </div>
    <div class="row" style="background:#1b1c20;color:#ccc">${keys.map((k) => cell(k, true)).join('')}</div>
    <style>.row{display:flex;flex-wrap:wrap;gap:12px;padding:18px;width:1264px}.c{display:flex;flex-direction:column;align-items:center;gap:4px;width:110px}</style></body></html>`;
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.setContent(html);
  await page.screenshot({ path: process.argv[at + 1], fullPage: true });
}
await browser.close();
console.log('Icons written to assets/.');
