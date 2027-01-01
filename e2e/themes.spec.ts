/** The built-in themes in a real browser: text that can be read, and a mark on what is open. */
import { expect, test } from '@playwright/test';
import { SYSTEM_PRESETS } from '../src/data/themePresets';
import { MODELS, openApp, row } from './fixtures';

/** The contrast of an element's text with the first filled background behind it. */
const contrast = (element: Element) => {
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const rgba = (color: string) => {
        pen.clearRect(0, 0, 1, 1);
        pen.fillStyle = color;
        pen.fillRect(0, 0, 1, 1);
        return pen.getImageData(0, 0, 1, 1).data;
    };
    const luminance = (color: Uint8ClampedArray) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
        const part = color[i] / 255;
        return sum + weight * (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
    }, 0);
    let behind: Element | null = element;
    while (behind?.parentElement && rgba(getComputedStyle(behind).backgroundColor)[3] < 255) behind = behind.parentElement;
    const [light, dark] = [getComputedStyle(element).color, getComputedStyle(behind!).backgroundColor]
        .map(color => luminance(rgba(color))).sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
};

const look = (element: Element) => {
    const { backgroundColor, borderTopColor } = getComputedStyle(element);
    return `${backgroundColor} ${borderTopColor}`;
};

for (const preset of SYSTEM_PRESETS.filter(({ id }) => ['light', 'retro', 'sketch'].includes(id))) {
    test(`${preset.name}: filled buttons can be read, and the open tab and row stand out`, async ({ page }) => {
        await openApp(page, MODELS.map(model => ({ ...model, source: 'HuggingFace', url: `https://huggingface.co/example/${model.id}` })));
        await page.evaluate(({ id, colors }) => {
            localStorage.setItem('aiModelDB_activePresetId', id);
            localStorage.setItem('aiModelDB_customColors', JSON.stringify(colors));
        }, preset);
        await page.reload();

        for (const name of ['LLM Model 1', 'LLM Model 2']) await page.getByRole('checkbox', { name: `Select ${name}` }).click();
        await row(page, 'Image Model 1').getByText('Image Model 1').click();
        await page.mouse.move(0, 0);

        const filled = [page.getByRole('button', { name: 'Compare (2)' }), page.getByRole('link', { name: 'HuggingFace' })];
        for (const button of filled) await expect.poll(() => button.evaluate(contrast)).toBeGreaterThan(4.5);

        const tab = (name: string) => page.getByRole('tab', { name });
        await expect.poll(() => tab('Models').evaluate(contrast)).toBeGreaterThan(4.5);
        expect(await tab('Models').evaluate(look)).not.toBe(await tab('Skills').evaluate(look));
        const open = page.locator('[role="row"][aria-current="true"]');
        await expect(open).toContainText('Image Model 1');
        expect(await open.evaluate(look)).not.toBe(await row(page, 'Audio Model 1').getByRole('row').evaluate(look));

        // In a small window the details lie over the list, and start below the header.
        await page.setViewportSize({ width: 1000, height: 700 });
        const sync = (await page.locator('#header-update-db-btn').boundingBox())!;
        const details = (await page.locator('#model-detail-panel').boundingBox())!;
        expect(details.y).toBeGreaterThan(sync.y + sync.height + 3); // 3: the drawn shadow
        const search = (await page.locator('header').first().boundingBox())!;
        expect(details.y).toBeGreaterThanOrEqual(search.y + search.height - 1);
    });
}
