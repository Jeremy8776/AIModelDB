import { test, expect } from '@playwright/test';
import { MODELS, openApp, row } from './fixtures';

// Every step asserts. A control that is missing must fail the test, not skip it.

test.describe('Core flows', () => {
    test('shows the welcome page when the database is empty', async ({ page }) => {
        await openApp(page, []);
        await expect(page.getByRole('heading', { name: 'Welcome to AI Model Database' })).toBeVisible();
    });

    test('lists the stored models', async ({ page }) => {
        await openApp(page);
        for (const model of MODELS) await expect(row(page, model.name)).toBeVisible();
    });

    test('adds a model that is still there after a reload', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: 'Add Model' }).click();
        const dialog = page.getByRole('dialog', { name: 'Add New Model' });
        await dialog.getByLabel('Model Name').fill('My Own Model');
        await dialog.getByLabel('Provider/Developer').fill('Me');
        await dialog.getByRole('button', { name: 'Add Model' }).click();
        await expect(dialog).toBeHidden();
        await expect(row(page, 'My Own Model')).toBeVisible();

        await page.waitForTimeout(1000); // the list saves 500 ms after a change
        await page.reload();
        await expect(row(page, 'My Own Model')).toBeVisible();
        await expect(row(page, 'LLM Model 1')).toBeVisible();
    });

    test('opens Settings, shows each tab, and closes with Escape', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        await openApp(page);
        await page.getByRole('button', { name: 'Settings', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Settings' });
        for (const tab of ['Data Sources', 'History & Rollback', 'API Config', 'Validation', 'Display', 'Agent Access', 'Security', 'System']) {
            await dialog.getByRole('navigation').getByRole('button', { name: tab }).click();
            await expect(dialog.getByRole('navigation').getByRole('button', { name: tab })).toBeVisible();
        }
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        expect(errors).toEqual([]);
    });

    test('says when the computer is offline', async ({ page, context }) => {
        await openApp(page);
        const notice = page.getByText(/offline/i).first();
        await expect(notice).toBeHidden();
        await context.setOffline(true);
        await expect(notice).toBeVisible();
        await context.setOffline(false);
        await expect(notice).toBeHidden();
    });
});

test.describe('Model table', () => {
    test.beforeEach(async ({ page }) => openApp(page));

    test('filters by search', async ({ page }) => {
        await page.getByPlaceholder(/^Search/).fill('Anthropic');
        await expect(row(page, 'LLM Model 2')).toBeVisible();
        await expect(page.locator('[data-index]')).toHaveCount(1);
    });

    test('opens a model with the keyboard and with a click', async ({ page }) => {
        const details = page.getByText('License, IP & Deployment');
        await page.keyboard.press('j');
        await page.keyboard.press('Enter');
        await expect(details).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(details).toBeHidden();
        await row(page, 'Image Model 1').getByText('Image Model 1').click();
        await expect(page.getByRole('heading', { name: 'Image Model 1' })).toBeVisible();
    });

    test('deletes the selected models after a question, and undoes it', async ({ page }) => {
        const question = page.getByRole('dialog', { name: /delete 2 selected models/i });
        const select = async () => {
            await page.getByRole('checkbox', { name: 'Select LLM Model 1' }).click();
            await page.getByRole('checkbox', { name: 'Select LLM Model 2' }).click();
            await page.getByTitle('Delete selected').click();
            await expect(question).toBeVisible();
        };
        await select();
        // Cancel has the focus, so a stray Enter deletes nothing.
        await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(question).toBeHidden();
        await expect(page.locator('[data-index]')).toHaveCount(4);

        await page.getByTitle('Delete selected').click();
        await question.getByRole('button', { name: 'Delete', exact: true }).click();
        await expect(page.locator('[data-index]')).toHaveCount(2);
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(page.locator('[data-index]')).toHaveCount(4);
    });

    test('deletes the whole database only after a yes', async ({ page }) => {
        await page.getByRole('button', { name: 'Settings', exact: true }).click();
        const settings = page.getByRole('dialog', { name: 'Settings' });
        await settings.getByRole('navigation').getByRole('button', { name: 'System' }).click();
        await settings.getByRole('button', { name: 'Delete DB' }).click();
        const question = page.getByRole('dialog', { name: 'Delete all local database data?' });
        await page.keyboard.press('Escape');
        await expect(question).toBeHidden();
        await expect(settings).toBeVisible(); // Escape closes the question only
        await expect(row(page, 'LLM Model 1')).toBeVisible();

        await settings.getByRole('button', { name: 'Delete DB' }).click();
        await question.getByRole('button', { name: 'Delete all data' }).click();
        const welcome = page.getByRole('heading', { name: 'Welcome to AI Model Database' });
        await expect(welcome).toBeVisible();
        await page.waitForTimeout(1000); // the lists save 500 ms after a change
        await page.reload();
        await expect(welcome).toBeVisible();
    });
});
