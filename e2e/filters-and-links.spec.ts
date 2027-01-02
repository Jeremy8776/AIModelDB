/** Each kind of filter on the three tabs, and each kind of link in the details, in a real browser. */
import { expect, test, type Page } from '@playwright/test';
import { MODELS, openApp, row } from './fixtures';

const MODEL_LIST = [
    { ...MODELS[0], url: 'https://huggingface.co/example/one', source: 'HuggingFace', repo: 'https://github.com/example/one', downloads: 5000, parameters: '7B', context_window: '200000', license: { ...MODELS[0].license, url: 'https://example.org/licence' }, pricing: [{ ...MODELS[0].pricing![0], source: 'OpenRouter', url: 'https://example.org/price' }], isFavorite: true },
    { ...MODELS[1], downloads: 10, context_window: '8000', hosting: { ...MODELS[1].hosting, weights_available: false }, license: { ...MODELS[1].license, commercial_use: false } },
    { ...MODELS[2], downloads: 900, parameters: '70B' },
    MODELS[3],
];
const SERVERS = [
    { id: 'io.example/npm', name: 'Npm server', source: 'mcp-registry', tags: [], namespaceVerified: true, packages: [{ registryType: 'npm', identifier: 'example', transport: { type: 'stdio' } }], repository: { url: 'https://github.com/example/npm', source: 'github' }, websiteUrl: 'https://example.org/npm' },
    { id: 'io.example/remote', name: 'Remote server', source: 'mcp-registry', tags: [], remotes: [{ type: 'streamable-http', url: 'https://example.org/mcp' }] },
    { id: 'io.example/old', name: 'Old server', source: 'mcp-registry', tags: [], _meta: { 'io.modelcontextprotocol.registry/official': { status: 'deprecated' } } },
    { id: 'io.example/bare', name: 'Bare server', source: 'mcp-registry', tags: [], isFavorite: true },
];
const SKILLS = [
    { id: 'pdf', name: 'Pdf skill', source: 'test', type: 'skill', origin: 'anthropic-official', redistributable: 'yes', family: 'Documents', tags: [], source_repo: { owner: 'example', repo: 'skills' }, license: { name: 'MIT', type: 'OSI', url: 'https://example.org/mit' } },
    { id: 'rule', name: 'Lint rule', source: 'test', type: 'rule', origin: 'third-party', redistributable: 'no', family: 'Code', tags: [], isFavorite: true },
];

const choose = async (page: Page, label: string, option: string) => {
    await page.getByRole('combobox', { name: label, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
};
const tick = (page: Page, name: string) => page.locator('aside').getByRole('checkbox', { name }).click();

/** Applies one filter, expects exactly these rows, and clears it again. */
async function filtered(page: Page, apply: () => Promise<unknown>, names: string[]) {
    await apply();
    await expect(page.locator('[data-index]')).toHaveCount(names.length);
    for (const name of names) await expect(row(page, name)).toHaveCount(1);
    await page.getByRole('button', { name: 'Clear All Filters' }).click();
}

/** Clicks it and gives the address that the app wanted to open. Nothing is opened. */
async function opened(page: Page, name: string | RegExp, role: 'link' | 'button' = 'button') {
    await page.evaluate(() => {
        const target = window as unknown as { asked: string[] };
        target.asked = [];
        window.open = url => { target.asked.push(String(url)); return null; };
    });
    await page.locator('#model-detail-panel').getByRole(role, { name }).first().click();
    return page.evaluate(() => (window as unknown as { asked: string[] }).asked.join(' '));
}

test.beforeEach(async ({ page }) => {
    await openApp(page, MODEL_LIST);
    await page.evaluate(({ servers, skills }) => {
        localStorage.setItem('aiModelDB_mcpServers', JSON.stringify(servers));
        localStorage.setItem('aiModelDB_skills', JSON.stringify(skills));
    }, { servers: SERVERS, skills: SKILLS });
    await page.reload();
    await expect(page.locator('[data-index]')).toHaveCount(4);
});

test('the filters scroll inside their card', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    const clear = page.getByRole('button', { name: 'Clear All Filters' });
    const body = clear.locator('..');
    const card = body.locator('..');
    expect(await body.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
    const [inner, outer] = [(await body.boundingBox())!, (await card.boundingBox())!];
    expect(inner.x + inner.width).toBeLessThan(outer.x + outer.width);
    expect(inner.y + inner.height).toBeLessThan(outer.y + outer.height);
    await body.evaluate(element => element.scrollTo(0, element.scrollHeight));
    await expect(page.getByRole('heading', { name: 'Filters', exact: true })).toBeInViewport();
});

test('the Console button covers neither the filters nor the last row', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('aiModelDB_settings', JSON.stringify({ configVersion: 2, showConsoleButton: true })));
    await page.setViewportSize({ width: 1280, height: 400 });
    await page.reload();
    const button = (await page.locator('.console-toggle-button').boundingBox())!;
    const card = page.getByRole('button', { name: 'Clear All Filters' }).locator('../..');
    const filters = (await card.boundingBox())!;
    const titleBar = 32; // Only the desktop app has it, and it pushes the filters down.
    expect(filters.y + filters.height + titleBar).toBeLessThanOrEqual(button.y);

    await page.getByRole('button', { name: 'Hide filters' }).click();
    await expect(page.locator('[data-index]')).toHaveCount(4);
    await page.locator('#root').evaluate(element => element.scrollTo(0, element.scrollHeight));
    await expect.poll(async () => {
        const last = (await page.locator('[data-index]').last().boundingBox())!;
        return last.y + last.height <= button.y;
    }).toBe(true);
});

test('models: each filter leaves the right rows', async ({ page }) => {
    const [one, two, image, audio] = MODEL_LIST.map(({ name }) => name);
    await filtered(page, () => tick(page, 'Favorites Only'), [one]);
    await filtered(page, () => tick(page, 'Open weights'), [one, image, audio]);
    await filtered(page, () => choose(page, 'Domain', 'LLM'), [one, two]);
    await filtered(page, () => choose(page, 'Context window', '128K or more'), [one]);
    await filtered(page, () => choose(page, 'Price per 1M tokens', 'Free'), [one]);
    await filtered(page, () => choose(page, 'Size (parameters)', 'Up to 8B'), [one]);
    await filtered(page, () => page.getByRole('spinbutton', { name: 'Min Downloads' }).fill('900'), [one, image]);
    await filtered(page, () => choose(page, 'License Type', 'Proprietary'), [two, audio]);
    await filtered(page, () => choose(page, 'Commercial Use', 'Not Allowed'), [two]);
    await filtered(page, () => page.getByRole('textbox', { name: 'Include Tags' }).pressSequentially('llm,'), [one, two]);
    await filtered(page, () => page.getByRole('textbox', { name: 'Exclude Tags' }).pressSequentially('llm,'), [image, audio]);
    await filtered(page, async () => { await tick(page, 'Open weights'); await choose(page, 'Domain', 'LLM'); }, [one]);
    await expect(page.locator('[data-index]')).toHaveCount(4);
});

test('MCP servers and skills: each filter leaves the right rows', async ({ page }) => {
    await page.getByRole('tab', { name: 'MCP Servers' }).click();
    await expect(page.locator('[data-index]')).toHaveCount(3); // the deprecated one is hidden
    await filtered(page, () => tick(page, 'Show deprecated'), SERVERS.map(({ name }) => name));
    await filtered(page, () => tick(page, 'Favorites Only'), ['Bare server']);
    await filtered(page, () => tick(page, 'Installable only'), ['Npm server', 'Remote server']);
    await filtered(page, () => tick(page, 'Has packages'), ['Npm server']);
    await filtered(page, () => tick(page, 'Has remote endpoints'), ['Remote server']);
    await filtered(page, () => choose(page, 'Transport', 'streamable-http'), ['Remote server']);
    await filtered(page, () => choose(page, 'Package registry', 'npm'), ['Npm server']);
    await filtered(page, () => choose(page, 'Provenance', 'Publisher namespace'), ['Npm server']);

    await page.getByRole('tab', { name: 'Skills' }).click();
    await expect(page.locator('[data-index]')).toHaveCount(2);
    await filtered(page, () => tick(page, 'Favorites Only'), ['Lint rule']);
    await filtered(page, () => choose(page, 'Type', 'Rule'), ['Lint rule']);
    await filtered(page, () => choose(page, 'Origin', 'Anthropic official'), ['Pdf skill']);
    await filtered(page, () => choose(page, 'Category', 'Documents'), ['Pdf skill']);
});

test('the links in the details open the right address', async ({ page }) => {
    await row(page, 'LLM Model 1').getByText('LLM Model 1').click();
    expect(await opened(page, 'HuggingFace', 'link')).toBe('https://huggingface.co/example/one');
    expect(await opened(page, 'Repository', 'link')).toBe('https://github.com/example/one');
    const panel = page.locator('#model-detail-panel');
    await expect(panel.locator('a[href="https://example.org/licence"]')).toHaveCount(1);
    await expect(panel.locator('a[href="https://example.org/price"]')).toHaveAttribute('target', '_blank');

    await page.getByRole('tab', { name: 'MCP Servers' }).click();
    await row(page, 'Npm server').getByText('Npm server').click();
    expect(await opened(page, /github\.com/)).toBe('https://github.com/example/npm');
    expect(await opened(page, /example\.org/)).toBe('https://example.org/npm');

    await page.getByRole('tab', { name: 'Skills' }).click();
    await row(page, 'Pdf skill').getByText('Pdf skill').click();
    expect(await opened(page, /github\.com/)).toBe('https://github.com/example/skills');
});
