// Draws docs/art/banner.png from banner.html. Run: node docs/art/pictures.mjs
// Needs Microsoft Edge, and the free Figtree and Inter fonts installed.
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const page = await (await chromium.launch({ channel: 'msedge' })).newPage({ viewport: { width: 1600, height: 600 } });
await page.goto(new URL('banner.html', import.meta.url).href);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: fileURLToPath(new URL('banner.png', import.meta.url)) });
await page.context().browser().close();
