import { readFile } from 'node:fs/promises';
import { test, expect, Page } from '@playwright/test';
import { MODELS, openApp } from './fixtures';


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
        await openApp(page);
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
        await dialog(page).getByRole('combobox', { name: 'Domain' }).click();
        await dialog(page).getByRole('option', { name: 'LLM', exact: true }).click();
        const file = await saveExport(page);
        expect(JSON.parse(file.text).map((m: { id: string }) => m.id).sort()).toEqual(['1', '2']);
    });

    test('closes on cancel', async ({ page }) => {
        await openExport(page);
        await dialog(page).getByRole('button', { name: 'Cancel' }).click();
        await expect(dialog(page)).toBeHidden();
    });
});
