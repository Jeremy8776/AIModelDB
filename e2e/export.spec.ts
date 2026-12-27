import { readFile } from 'node:fs/promises';
import { test, expect, Page } from '@playwright/test';

const license = (name: string, type: string) => ({ name, type, commercial_use: true, attribution_required: false, share_alike: false, copyleft: false });
const hosting = { weights_available: true, api_available: true, on_premise_friendly: true };
const MODELS = [
    { id: '1', name: 'LLM Model 1', provider: 'OpenAI', domain: 'LLM', source: 'test', license: license('MIT', 'OSI'), hosting, tags: ['llm', 'chat'], pricing: [{ model: 'Free', unit: '1M tokens', input: 0, output: 0, currency: 'USD' }] },
    { id: '2', name: 'LLM Model 2', provider: 'Anthropic', domain: 'LLM', source: 'test', license: license('Proprietary', 'Proprietary'), hosting, tags: ['llm'] },
    { id: '3', name: 'Image Model 1', provider: 'Stability', domain: 'ImageGen', source: 'test', license: license('Apache-2.0', 'OSI'), hosting, tags: ['image', 'diffusion'] },
    { id: '4', name: 'Audio Model 1', provider: 'OpenAI', domain: 'TTS', source: 'test', license: license('Proprietary', 'Proprietary'), hosting, tags: ['audio', 'tts'] },
];

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Export Models' });

async function openExport(page: Page) {
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(dialog(page)).toBeVisible();
}

/** Presses Export in the dialog and returns the saved file. */
async function saveExport(page: Page) {
    const download = page.waitForEvent('download');
    await dialog(page).getByRole('button', { name: 'Export', exact: true }).click();
    const file = await download;
    return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
}

test.describe('Export dialog', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.evaluate((models) => {
            localStorage.clear();
            // An older config version opens the setup wizard over the page.
            localStorage.setItem('aiModelDB_settings', JSON.stringify({ configVersion: 2 }));
            localStorage.setItem('aiModelDB_models', JSON.stringify(models));
        }, MODELS);
        await page.reload();
        await expect(page.getByText('LLM Model 1').first()).toBeVisible();
    });

    test('saves the full database as one JSON bundle', async ({ page }) => {
        await openExport(page);
        await dialog(page).getByText('Entire Database').click();
        const file = await saveExport(page);
        expect(file.name).toMatch(/\.json$/);
        const bundle = JSON.parse(file.text);
        expect(bundle.counts.models).toBe(MODELS.length);
        expect(bundle).toMatchObject({ schemaVersion: 1, mcpServers: [], skills: [] });
    });

    test('saves all models as CSV, with a free price as 0', async ({ page }) => {
        await openExport(page);
        await dialog(page).getByText('All models').click();
        await dialog(page).getByRole('button', { name: /CSV/ }).click();
        const file = await saveExport(page);
        expect(file.name).toMatch(/\.csv$/);
        expect(file.text.trim().split('\n')).toHaveLength(MODELS.length + 1);
        expect(file.text).toContain('Free:1M tokens:0/0:');
    });

    test('saves only the models that match the filters', async ({ page }) => {
        await openExport(page);
        await dialog(page).getByText('Custom Filter').click();
        await dialog(page).getByRole('button', { name: 'All', exact: true }).first().click();
        await dialog(page).getByRole('button', { name: 'LLM', exact: true }).click();
        const file = await saveExport(page);
        expect(JSON.parse(file.text).map((m: { id: string }) => m.id).sort()).toEqual(['1', '2']);
    });

    test('closes on cancel', async ({ page }) => {
        await openExport(page);
        await dialog(page).getByRole('button', { name: 'Cancel' }).click();
        await expect(dialog(page)).toBeHidden();
    });
});
