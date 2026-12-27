/** A small known database, stored before the page loads, so every test starts from the same place. */
import { expect, Page } from '@playwright/test';

const license = (name: string, type: string) => ({ name, type, commercial_use: true, attribution_required: false, share_alike: false, copyleft: false });
const hosting = { weights_available: true, api_available: true, on_premise_friendly: true };

export const MODELS = [
    { id: '1', name: 'LLM Model 1', provider: 'OpenAI', domain: 'LLM', source: 'test', license: license('MIT', 'OSI'), hosting, tags: ['llm', 'chat'], pricing: [{ model: 'Free', unit: '1M tokens', input: 0, output: 0, currency: 'USD' }] },
    { id: '2', name: 'LLM Model 2', provider: 'Anthropic', domain: 'LLM', source: 'test', license: license('Proprietary', 'Proprietary'), hosting, tags: ['llm'] },
    { id: '3', name: 'Image Model 1', provider: 'Stability', domain: 'ImageGen', source: 'test', license: license('Apache-2.0', 'OSI'), hosting, tags: ['image', 'diffusion'] },
    { id: '4', name: 'Audio Model 1', provider: 'OpenAI', domain: 'TTS', source: 'test', license: license('Proprietary', 'Proprietary'), hosting, tags: ['audio', 'tts'] },
];

/** Opens the app with these models. With none it shows the welcome page. */
export async function openApp(page: Page, models: unknown[] = MODELS) {
    await page.goto('/');
    await page.evaluate((stored) => {
        localStorage.clear();
        // An older config version opens the setup wizard over the page.
        localStorage.setItem('aiModelDB_settings', JSON.stringify({ configVersion: 2 }));
        if (stored.length > 0) localStorage.setItem('aiModelDB_models', JSON.stringify(stored));
    }, models);
    await page.reload();
    await expect(page.locator('header').first()).toBeVisible();
}

/** The table row of a model. */
export const row = (page: Page, name: string) => page.locator('[data-index]').filter({ hasText: name });
