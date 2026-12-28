// Makes the README's pictures of the app: demo.gif, tabs.gif, models.png, details.png and review.png.
// Run: node docs/art/records.mjs (once), then node docs/art/screens.mjs [name ...]
// Needs Microsoft Edge and ffmpeg.
//
// The interface is the real one, with real public records from a sync. Three things are staged: the mouse, the
// timing, and the agent. No agent is connected: this script hands the app the call that an agent would send, and
// the app's own code works out the change, queues it, and applies it.
import { fileURLToPath } from 'node:url';
import { loadRecords, openApp } from './app.mjs';
import { Film } from './film.mjs';

const QUERY = 'domain:LLM license:MIT source:openrouter';
const MODEL = 'DeepSeek: DeepSeek V4 Pro 0423';
/** The size is a fact from the model card that the evidence link opens. The synced record does not have it. */
const EDIT = {
    name: 'enrich_model',
    args: {
        id: 'openrouter:deepseek/deepseek-v4-pro',
        fields: { parameters: '1.6T' },
        evidence_url: 'https://huggingface.co/deepseek-ai/DeepSeek-V4-Pro',
    },
};

const picture = (name) => fileURLToPath(new URL(name, import.meta.url));
const row = (page, name) => page.locator('[data-index]').filter({ hasText: name }).first();
const tab = (page, name) => page.getByRole('tab', { name }).or(page.getByRole('button', { name, exact: true })).first();
const panel = (page) => page.locator('#model-detail-panel');
const panelBox = (page) => panel(page).locator('> div').first();
const factsTitle = (page) => panel(page).getByText('Meta', { exact: true });

/** Waits until the details of the clicked model are there. */
async function opened(page) {
    await panel(page).waitFor();
    await page.waitForTimeout(300);
    await panel(page).getByText('Loading details').waitFor({ state: 'detached' });
}

/** The call an agent sends while "Queue for my review" is on. The review pop-up opens by itself. */
async function agentEdit(page) {
    await page.evaluate(({ name, args }) => window.readmeAgent.call({
        callId: 'readme', name, args, options: { writeMode: 'review', client: 'Claude Code' },
    }), EDIT);
    const [result] = await page.evaluate(() => window.readmeAgent.results);
    if (!result?.ok) throw new Error(`The app refused the edit: ${result?.error}`);
    const dialog = page.getByRole('dialog').filter({ hasText: 'Review list' });
    await dialog.waitFor();
    return dialog;
}

/** Opens the model of the demo. */
async function openModel(page) {
    await page.getByPlaceholder(/^Search/).fill(QUERY);
    await row(page, MODEL).click();
    await opened(page);
}

const make = {
    async demo(records) {
        const { page, close } = await openApp(records, { width: 1400, height: 720, scale: 1.1 });
        try {
            // The window is wider than the film. The camera starts at the search field and then moves right.
            const film = new Film(page, 'demo', { clip: { x: 0, y: 0, width: 1104, height: 720 } });
            const RIGHT = 1400 - 1104;
            const model = row(page, MODEL);
            await film.start(620, 400);
            await film.hold(1000);
            await film.point(page.getByPlaceholder(/^Search/), { dx: 0.4 });
            await film.click();
            await film.type(QUERY);
            await film.hold(700);
            await film.point(page.locator('body'), { dx: 0.43, dy: 0.17, ms: 400 });
            await film.click(); // an empty place, to close the suggestions
            await page.waitForTimeout(300);
            await film.pan(RIGHT);
            await film.hold(1300);
            await film.point(model, { dx: 0.2 });
            await film.click();
            await opened(page);
            await film.hold(1700);
            const facts = factsTitle(page);
            await film.scroll(panelBox(page), facts);
            await film.hold(2200);
            const dialog = await agentEdit(page);
            await film.hold(2200);
            await film.point(dialog.getByRole('button', { name: 'Approve' }));
            await film.click();
            await dialog.getByRole('button', { name: 'Approve' }).waitFor({ state: 'detached' });
            await film.hold(500);
            await film.point(dialog.getByRole('button', { name: 'Close' }));
            await film.click();
            await dialog.waitFor({ state: 'detached' });
            await film.hold(2600);
            film.save();
        } finally {
            await close();
        }
    },
    /** One search word, and what it finds in each of the three lists. */
    async tabs(records) {
        const { page, close } = await openApp(records, { width: 1120, height: 620, scale: 1.25 });
        try {
            await page.getByPlaceholder(/^Search/).fill('speech');
            await page.getByPlaceholder(/^Search/).blur();
            await page.waitForTimeout(600);
            const film = new Film(page, 'tabs', { clip: { x: 310, y: 142, width: 804, height: 452 } });
            await film.start(700, 480);
            await film.hold(2400);
            for (const name of ['MCP Servers', 'Skills']) {
                await film.point(tab(page, name));
                await film.click();
                await page.waitForTimeout(500);
                await film.hold(2600);
            }
            await film.point(tab(page, 'Models'));
            await film.click();
            await page.waitForTimeout(500);
            await film.hold(400);
            film.save();
        } finally {
            await close();
        }
    },
    /** The Models tab, with a search and a filter in use. */
    async models(records) {
        const { page, close } = await openApp(records, { width: 1400, height: 800, scale: 1.5 });
        try {
            await page.locator('aside input[type=number]').fill('500000');
            await page.getByPlaceholder(/^Search/).fill('source:openrouter');
            await page.getByPlaceholder(/^Search/).blur();
            await page.waitForTimeout(800);
            await page.mouse.move(700, 5);
            await page.screenshot({ path: picture('models.png') });
        } finally {
            await close();
        }
    },
    /** The facts of one model: its scores, tags and sources. */
    async details(records) {
        const { page, close } = await openApp(records, { width: 1400, height: 1090, scale: 2 });
        try {
            await openModel(page);
            await page.mouse.move(700, 5);
            const [box, title] = [await panelBox(page).boundingBox(), await factsTitle(page).boundingBox()];
            await panelBox(page).evaluate((element, top) => { element.scrollTop = top; }, title.y - box.y - 32);
            await page.waitForTimeout(300);
            const card = await factsTitle(page).locator('xpath=ancestor::section').boundingBox();
            const links = await panel(page).locator('section a').last().boundingBox();
            await page.screenshot({ path: picture('details.png'), clip: { ...card, height: links.y + links.height + 20 - card.y } });
        } finally {
            await close();
        }
    },
    /** The review pop-up with the agent's edit in it. */
    async review(records) {
        const { page, close } = await openApp(records, { width: 1120, height: 620, scale: 2 });
        try {
            const dialog = await agentEdit(page);
            const { x, y, width, height } = await dialog.locator('> div').first().boundingBox();
            await page.screenshot({ path: picture('review.png'), clip: { x: x - 24, y: y - 24, width: width + 48, height: height + 48 } });
        } finally {
            await close();
        }
    },
};

const names = process.argv.slice(2);
const records = loadRecords();
for (const name of names.length ? names : Object.keys(make)) {
    if (!make[name]) throw new Error(`Unknown picture "${name}". Choose from: ${Object.keys(make).join(', ')}`);
    await make[name](records);
}
