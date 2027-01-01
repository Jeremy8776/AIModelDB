/**
 * npm run check:sources: reads every source that needs no key from the real servers, and compares
 * the result with the last good run in source-counts.json. Started by hand before a release, because
 * the unit tests use saved samples and cannot notice that a server has changed.
 *
 *   npm run check:sources                     everything, one to two minutes
 *   npm run check:sources -- pypi ollama      only the sources whose name holds one of these words
 *   npm run check:sources -- --save           stores the counts of every source that is not red
 *
 * A source that is not available in this country is shown with -- and is not red.
 * GITHUB_TOKEN in the environment raises the limit of the GitHub API. It is never printed.
 * The app's own code runs here in Node through Vite, and its requests go through the real Electron
 * proxy (electron/ipc-proxy.js). So a host missing from the allowlist, a size limit or a timeout makes
 * a source red here just as it fails in the app.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { filledFields, problemsOf } from './source-report.mjs';

const require = createRequire(import.meta.url);
const { registerProxyHandlers } = require('../electron/ipc-proxy.js');
const { version } = require('../package.json');

const COUNTS = new URL('./source-counts.json', import.meta.url);
/** Their lists are "what is new" or a search result, so the count says nothing. */
const VARIES = new Set(['mcp/mcp-registry', 'mcp/github', 'skills/github-skills', 'skills/system-prompts-github']);
const NEEDS_KEY = new Set(['models/artificialAnalysis', 'mcp/glama']);
const AT_ONCE = 6;
const LIMIT_MS = 5 * 60 * 1000;

const args = process.argv.slice(2);
const save = args.includes('--save');
const words = args.filter((arg) => !arg.startsWith('--')).map((word) => word.toLowerCase());
const gitHubToken = process.env.GITHUB_TOKEN || undefined;

/** Counts the requests and bytes of the source that runs in this async context. */
const usage = new AsyncLocalStorage();
const countingFetch = async (url, init) => {
    const response = await fetch(url, init);
    const body = await response.arrayBuffer();
    const counter = usage.getStore();
    if (counter) {
        counter.requests++;
        counter.bytes += body.byteLength;
    }
    return new Response(body.byteLength ? body : null, { status: response.status, headers: response.headers });
};
const handlers = new Map();
registerProxyHandlers({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) }, isDev: false, fetchImpl: countingFetch,
    userAgent: `AIModelDB/${version} (+https://github.com/Jeremy8776/AIModelDB)`,
});
const appPage = { senderFrame: { url: 'file:///app/dist/index.html' } };
globalThis.window = { electronAPI: {
    proxyRequest: (request) => handlers.get('proxy-request')(appPage, request),
    proxyCancel: (id) => handlers.get('proxy-cancel')(appPage, id),
} };
globalThis.DOMParser = new JSDOM('').window.DOMParser;

// The app's own log lines would hide the report.
const print = (line) => process.stdout.write(`${line}\n`);
for (const level of ['log', 'info', 'debug', 'warn', 'error']) console[level] = () => {};

const vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
const load = (path) => vite.ssrLoadModule(path);

/** Every source that runs without a key: { id, run(signal) => { records, warnings } }. */
async function allSources() {
    const [{ createModelSources }, { enabledBenchmarkSources }, { mcpSourceJobs }, { skillSourceJobs }, catalog] = await Promise.all([
        load('/src/services/sync/modelSources.ts'), load('/src/services/sync/BenchmarkService.ts'),
        load('/src/services/sync/mcpSourceJobs.ts'), load('/src/services/sync/skillSourceJobs.ts'), load('/src/services/sources/entitySources.ts'),
    ]);
    const options = { dataSources: Object.fromEntries(catalog.MODEL_SOURCES.map(({ key }) => [key, true])), gitHubToken, fullRefresh: true };
    const models = createModelSources().filter((source) => source.isEnabled(options)).map((source) => ({
        id: `models/${source.id}`,
        run: async (signal) => {
            const result = await source.fetch(options, { abortSignal: signal });
            const final = result.details ? await result.details() : result;
            return { records: final.complete, warnings: final.warnings ?? [] };
        },
    }));
    const scores = enabledBenchmarkSources(options).map((source) => ({
        id: `models/${source.id}`,
        run: async (signal) => {
            const result = await source.fetch({ gitHubToken, abortSignal: signal });
            return { records: result.scores, warnings: result.warnings };
        },
    }));
    const jobs = (category, makeJobs) => makeJobs(new AbortController().signal).map(({ key }) => ({
        id: `${category}/${key}`,
        run: async (signal) => {
            const records = [];
            const warnings = [];
            await makeJobs(signal).find((job) => job.key === key).run({ add: (page) => records.push(...page), warn: (message) => warnings.push(message) });
            return { records, warnings };
        },
    }));
    return [
        ...models, ...scores,
        ...jobs('mcp', (signal) => mcpSourceJobs({ stored: [], fullRefresh: true, gitHubToken, signal, onDeleted: () => {} })),
        ...jobs('skills', (signal) => skillSourceJobs(signal, gitHubToken)),
    ];
}

async function check({ id, run }) {
    const counter = { requests: 0, bytes: 0 };
    const started = Date.now();
    let result;
    try {
        const { records, warnings } = await usage.run(counter, () => run(AbortSignal.timeout(LIMIT_MS)));
        result = { count: records.length, fields: filledFields(records), warnings };
    } catch (error) {
        result = { count: 0, fields: [], warnings: [], error: error instanceof Error ? error.message : String(error) };
    }
    return { id, ...result, ...counter, seconds: (Date.now() - started) / 1000 };
}

const before = JSON.parse(readFileSync(COUNTS, 'utf8'));
const sources = (await allSources()).filter(({ id }) => !NEEDS_KEY.has(id)).filter(({ id }) => words.length === 0 || words.some((word) => id.toLowerCase().includes(word)));
const red = [];
const good = {};
const queue = [...sources];
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let source = queue.shift(); source; source = queue.shift()) {
        const now = await check(source);
        const blocked = /not available in your region/.test(now.error ?? '');
        const problems = blocked ? [] : problemsOf(now, before[now.id], { varies: VARIES.has(now.id) });
        if (problems.length > 0) red.push(now.id);
        else if (!blocked) good[now.id] = { count: now.count, fields: now.fields };
        print(`${blocked ? '--  ' : problems.length > 0 ? 'RED ' : 'ok  '} ${now.id.padEnd(34)} ${String(now.count).padStart(6)} records ${now.seconds.toFixed(1).padStart(6)} s ${String(now.requests).padStart(4)} requests ${(now.bytes / 1e6).toFixed(1).padStart(6)} MB`);
        for (const line of [...(blocked ? [now.error] : problems), ...now.warnings]) print(`       ${line}`);
    }
}));
await vite.close();

print(`\n${sources.length - red.length} of ${sources.length} sources are fine.${red.length > 0 ? ` Red: ${red.sort().join(', ')}` : ''}`);
if (save) {
    const next = Object.fromEntries(Object.entries({ ...before, ...good }).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(COUNTS, `${JSON.stringify(next, null, 1)}\n`);
    print('Saved the counts of the sources that are fine.');
}
process.exit(red.length > 0 ? 1 : 0);
