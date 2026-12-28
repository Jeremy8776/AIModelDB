// Draws docs/art/banner.png from banner.html. Run: node docs/art/pictures.mjs (uses the Edge that comes with Windows)
import { chromium } from '@playwright/test';

const page = await (await chromium.launch({ channel: 'msedge' })).newPage({ viewport: { width: 1600, height: 600 } });
await page.goto(new URL('banner.html', import.meta.url).href);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: 'docs/art/banner.png' });
await page.context().browser().close();
