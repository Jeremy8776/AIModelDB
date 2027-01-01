/** The shared table in a real browser: focus, scrolling and the selection of MCP servers. */
import { expect, test, type Locator } from '@playwright/test';
import { openApp, row } from './fixtures';

const SERVERS = Array.from({ length: 80 }, (_, i) => ({
    id: `io.example/server-${i}`, name: `Server ${String(i).padStart(2, '0')}`, source: 'mcp-registry', description: null, tags: [],
    repository: { url: `https://github.com/example/server-${i}`, source: 'github' },
}));

const top = async (locator: Locator) => (await locator.boundingBox())!.y;

test.beforeEach(async ({ page }) => {
    await openApp(page);
    await page.evaluate(servers => localStorage.setItem('aiModelDB_mcpServers', JSON.stringify(servers)), SERVERS);
    await page.reload();
    await page.getByRole('tab', { name: 'Models' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('grid', { name: 'MCP Servers' })).toHaveAttribute('aria-rowcount', '81');
});

test('the focus goes with the arrows, and never under the header', async ({ page }) => {
    const current = page.locator('[role="row"]:focus');
    for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowDown');
    await expect(current).toHaveAttribute('aria-rowindex', '41');
    await expect(current).toBeInViewport({ ratio: 1 });

    for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowUp');
    await expect(current).toHaveAttribute('aria-rowindex', '16');
    const header = page.getByRole('columnheader', { name: 'Name' });
    await expect.poll(async () => await top(current) - await top(header)).toBeGreaterThan(20);
});

test('deletes the selected servers after a question, and undoes it', async ({ page }) => {
    const grid = page.getByRole('grid', { name: 'MCP Servers' });
    await expect(page.getByTitle('Delete selected')).toHaveCount(0);
    const names = await page.locator('[data-index] [role="gridcell"]:nth-child(2) span:first-child').allInnerTexts();
    for (const name of names.slice(0, 2)) await page.getByRole('checkbox', { name: `Select ${name}` }).click();
    await page.getByTitle('Delete selected').click();
    const question = page.getByRole('dialog', { name: /delete 2 selected MCP servers/i });
    await question.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(grid).toHaveAttribute('aria-rowcount', '79');
    await expect(row(page, names[0])).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(grid).toHaveAttribute('aria-rowcount', '81');
});

test('a row is the only box in its place: the element around it has no look of its own', async ({ page }) => {
    const wrapper = page.locator('[data-index="1"]');
    await expect(wrapper).toHaveCSS('border-top-width', '0px');
    await expect(wrapper).toHaveCSS('box-shadow', 'none');
    await expect(wrapper).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});

test('"Scroll to top" stays clear of the selection bar', async ({ page }) => {
    for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('x');
    const button = (await page.getByRole('button', { name: 'Scroll to top' }).boundingBox())!;
    const bar = (await page.getByRole('group', { name: '1 selected' }).boundingBox())!;
    expect(button.y + button.height).toBeLessThan(bar.y);
});
