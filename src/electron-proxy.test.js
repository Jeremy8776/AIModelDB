/** The proxy-request IPC contract: errors, redaction, paging, limits, cancel, approved origins. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerProxyHandlers } from '../electron/ipc-proxy.js';
import { errorSnippet, retryAfterSeconds, MAX_SNIPPET_CHARS } from '../electron/proxy-response.js';

const PAGE = { senderFrame: { url: 'file:///app/dist/index.html' } };
const MB = 1024 * 1024;
const json = (body, init = {}) => new Response(JSON.stringify(body), { status: 200, ...init, headers: { 'content-type': 'application/json', ...init.headers } });

function setup({ fetchImpl = vi.fn(async () => json({ ok: true })), approved = [], addresses = ['127.0.0.1'] } = {}) {
    const handlers = new Map();
    const lookup = vi.fn(async () => addresses.map((address) => ({ address })));
    registerProxyHandlers({
        ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
        isDev: false,
        userAgent: 'AIModelDB/1.0',
        isApprovedOrigin: (origin) => approved.includes(origin),
        fetchImpl,
        lookup,
    });
    return {
        fetchImpl,
        lookup,
        request: (options) => handlers.get('proxy-request')(PAGE, options),
        call: (name, event, ...args) => handlers.get(name)(event, ...args),
    };
}
// Accepts the connection, then answers only when it is aborted.
const hangingFetch = () => vi.fn((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
}));

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('proxy-request errors', () => {
    it('returns status, a redacted body and Retry-After', async () => {
        const key = 'sk-ant-api03-AbCdEf1234567890';
        const { request } = setup({
            fetchImpl: vi.fn(async () => json({ error: { message: `Rate limit reached for ${key}` } }, { status: 429, headers: { 'retry-after': '12' } })),
        });
        const result = await request({ url: 'https://api.anthropic.com/v1/messages', method: 'POST', headers: { 'x-api-key': key }, body: {} });
        expect(result).toMatchObject({ success: false, status: 429, retryAfter: 12, error: 'Request failed: 429' });
        expect(result.errorBody).toContain('Rate limit reached');
        expect(JSON.stringify(result)).not.toContain(key);
        expect(JSON.stringify(console.error.mock.calls)).not.toContain(key);
    });

    it('keeps the status when the error body is too large to read', async () => {
        const { request } = setup({ fetchImpl: vi.fn(async () => new Response('x'.repeat(MB), { status: 503 })) });
        expect(await request({ url: 'https://api.openai.com/v1/models' })).toMatchObject({ success: false, status: 503, errorBody: undefined });
    });

    it('has no status when the request never got an answer', async () => {
        const { request } = setup({ fetchImpl: vi.fn(async () => { throw new Error('fetch failed'); }) });
        const result = await request({ url: 'https://api.openai.com/v1/models' });
        expect(result).toEqual({ success: false, error: 'fetch failed' });
    });
});

describe('errorSnippet', () => {
    const request = { url: 'https://generativelanguage.googleapis.com/v1/m?key=plainlookingvalue', headers: { Authorization: 'Bearer my-own-gateway-pass' } };
    it('removes the credentials that were sent, whatever they look like', () => {
        const out = errorSnippet('bad my-own-gateway-pass and plainlookingvalue', request);
        expect(out).toBe('bad [redacted] and [redacted]');
    });

    it('removes other key-like text', () => {
        const secrets = [
            'sk-proj-abcDEF1234567890', 'sk-abcd********wxyz', 'gsk_abcdefgh12345678', 'hf_AbCdEfGhIjKlMnOp', 'AIzaSyA1234567890abcdefg',
            'github_pat_11ABCDEFG0abcdef', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc', '0123456789abcdef0123456789abcdef',
        ];
        for (const secret of secrets) expect(errorSnippet(`Incorrect API key provided: ${secret}.`, request), secret).not.toContain(secret.slice(0, 12));
        expect(errorSnippet('{"access_token": "short1", "password":"hunter2"}', request)).not.toMatch(/short1|hunter2/);
        expect(errorSnippet('Authorization: Bearer abc', request)).not.toContain('abc');
    });

    it('removes the values of custom headers, also short ones and ones JSON has to escape', () => {
        const custom = { url: 'http://llm.lan:1234/v1', headers: { Accept: 'application/json', 'X-Team': 'blue sky-pass', 'X-Pin': '4821', 'X-Quote': 'pa"ss-word' } };
        expect(errorSnippet('{"error":"bad blue sky-pass, sky-pass, 4821 or pa\\"ss-word"}', custom)).toBe('{"error":"bad [redacted], [redacted], [redacted] or [redacted]"}');
        expect(errorSnippet('send application/json, id 148210', custom)).toBe('send application/json, id 148210');
    });

    it('leaves the useful part readable', () => {
        const text = 'model: claude-3-5-sonnet-20241022 not found. max_tokens: 4096 > 2048. deepseek-r1-distill-llama-70b-preview';
        expect(errorSnippet(text, request)).toBe(text);
    });

    it('is capped, and redacts before it cuts', () => {
        const out = errorSnippet(`${'a '.repeat(MAX_SNIPPET_CHARS / 2 - 5)}sk-proj-abcDEF1234567890${' b'.repeat(500)}`, request);
        expect(out.length).toBeLessThanOrEqual(MAX_SNIPPET_CHARS);
        expect(out).not.toContain('sk-');
        expect(errorSnippet('  ', request)).toBeUndefined();
    });
});

describe('retryAfterSeconds', () => {
    const at = (value) => retryAfterSeconds(new Headers(value ? { 'retry-after': value } : {}), Date.parse('2026-12-27T12:00:00Z'));
    it('reads seconds and HTTP dates, and ignores the rest', () => {
        expect(at('30')).toBe(30);
        expect(at('Sun, 27 Dec 2026 12:01:30 GMT')).toBe(90);
        expect(at('Sun, 27 Dec 2026 11:00:00 GMT')).toBe(0);
        expect(at('soon')).toBeUndefined();
        expect(at(null)).toBeUndefined();
    });

    it('works out the wait from the reset time GitHub gives, only when nothing is left', () => {
        const now = Date.parse('2026-12-27T12:00:00Z');
        const github = (remaining) => retryAfterSeconds(new Headers({ 'x-ratelimit-remaining': remaining, 'x-ratelimit-reset': String(now / 1000 + 42) }), now);
        expect(github('0')).toBe(42);
        expect(github('7')).toBeUndefined();
    });
});

describe('proxy-request paging', () => {
    const withLink = async (link, url = 'https://huggingface.co/api/models?limit=1') => (
        await setup({ fetchImpl: vi.fn(async () => json([], { headers: { link } })) }).request({ url })
    ).nextUrl;

    it('returns the next page on the same host', async () => {
        expect(await withLink('<https://huggingface.co/api/models?cursor=a%2Cb>; rel="next"')).toBe('https://huggingface.co/api/models?cursor=a%2Cb');
        expect(await withLink('<https://api.github.com/x?page=1>; rel="prev", </x?page=3>; rel="next"', 'https://api.github.com/x?page=2')).toBe('https://api.github.com/x?page=3');
    });

    it('drops a next page elsewhere, even on another allowed host', async () => {
        for (const link of [
            '<https://github.com/api>; rel="next"', '<https://evil.example/>; rel="next"', '<http://huggingface.co/api>; rel="next"',
            '<https://huggingface.co:8443/>; rel="next"', '<http://127.0.0.1/>; rel=next', '<https://huggingface.co/last>; rel="last"', 'garbage',
        ]) expect(await withLink(link), link).toBeUndefined();
    });
});

describe('proxy-request size limits', () => {
    const declared = (url, bytes) => setup({
        fetchImpl: vi.fn(async () => new Response('{}', { headers: { 'content-length': String(bytes) } })),
    }).request({ url });

    it('reads 50 MB at most', async () => {
        expect((await declared('https://pypi.org/pypi/x/json', 49 * MB)).success).toBe(true);
        expect((await declared('https://pypi.org/pypi/x/json', 51 * MB)).error).toMatch(/size limit/);
    });
});

describe('the name the app gives itself', () => {
    it('is the same for data and images, and a User-Agent set by the user wins', async () => {
        const fetchImpl = vi.fn(async () => json({}));
        const { request, call } = setup({ fetchImpl });
        await request({ url: 'https://pypi.org/pypi/x/json' });
        await call('proxy-image', PAGE, 'https://huggingface.co/a.png');
        await request({ url: 'https://pypi.org/pypi/x/json', headers: { 'user-agent': 'mine' } });
        const names = fetchImpl.mock.calls.map(([, init]) => new Headers(init.headers).get('user-agent'));
        expect(names).toEqual(['AIModelDB/1.0', 'AIModelDB/1.0', 'mine']);
    });
});

describe('proxy-request time limit and cancel', () => {
    const LLM = { url: 'https://api.openai.com/v1/chat/completions', method: 'POST', body: {} };

    it('gives longRunning POSTs about five minutes, and nothing else', async () => {
        const timeout = vi.spyOn(AbortSignal, 'timeout');
        const { request } = setup();
        await request({ ...LLM, longRunning: true });
        await request(LLM);
        await request({ url: LLM.url, method: 'GET', longRunning: true });
        await request({ ...LLM, longRunning: 'yes' });
        expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([295000, 45000, 45000, 45000]);
    });

    it('stops the calls with that request id only', async () => {
        const { request, call } = setup({ fetchImpl: hangingFetch() });
        let otherDone = false;
        const first = request({ ...LLM, requestId: 'job-1' });
        const second = request({ ...LLM, requestId: 'job-1' });
        const other = request({ ...LLM, requestId: 'job-2' }).then((result) => { otherDone = true; return result; });
        await call('proxy-cancel', { senderFrame: { url: 'https://evil.example/' } }, 'job-1'); // not our page
        await call('proxy-cancel', PAGE, 'job-1');
        expect(await first).toEqual({ success: false, error: 'Request cancelled' });
        expect(await second).toEqual({ success: false, error: 'Request cancelled' });
        expect(otherDone).toBe(false);
        await call('proxy-cancel', PAGE, 'job-2');
        expect(await other).toMatchObject({ success: false });
        await call('proxy-cancel', PAGE, 'unknown');
    });

    it('stops while the body is still arriving', async () => {
        const { request, call } = setup({
            fetchImpl: vi.fn(async (_url, { signal }) => new Response(new ReadableStream({
                start(controller) { signal.addEventListener('abort', () => controller.error(signal.reason)); },
            }))),
        });
        const pending = request({ ...LLM, requestId: 'job' });
        await new Promise((resolve) => setTimeout(resolve, 5));
        await call('proxy-cancel', PAGE, 'job');
        expect(await pending).toEqual({ success: false, error: 'Request cancelled' });
    });
});

describe('proxy-request to approved origins', () => {
    const HOST = 'http://llm.lan:1234';
    const headers = { 'X-Custom-Auth': 'plain words' };

    it('sends custom headers there, and never returns or logs their values', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        for (const answer of [
            new Response('no access for plain words', { status: 403 }),
            new Response('plain words', { headers: { 'content-type': 'application/json' } }), // not JSON
        ]) {
            const { request, fetchImpl } = setup({ approved: [HOST], fetchImpl: vi.fn(async () => answer) });
            const result = await request({ url: `${HOST}/v1/models`, headers });
            expect(fetchImpl.mock.calls[0][1].headers).toMatchObject(headers);
            expect(result.success).toBe(false);
            expect(JSON.stringify([result, console.error.mock.calls, log.mock.calls])).not.toContain('plain');
        }
    });

    it('does not send custom headers to a built-in host or local Ollama', async () => {
        for (const url of ['https://api.openai.com/v1/models', 'http://localhost:11434/api/tags']) {
            const { request, fetchImpl } = setup({ approved: [HOST] });
            await request({ url, headers });
            expect(fetchImpl.mock.calls[0][1].headers, url).toEqual({ 'User-Agent': 'AIModelDB/1.0' });
        }
    });

    it('reaches an approved address and refuses it otherwise', async () => {
        expect(await setup({ approved: [HOST], addresses: ['192.168.1.20'] }).request({ url: `${HOST}/v1/models` })).toMatchObject({ success: true, status: 200 });
        const blocked = setup();
        expect(await blocked.request({ url: `${HOST}/v1/models` })).toMatchObject({ success: false });
        expect(blocked.fetchImpl).not.toHaveBeenCalled();
    });

    it('refuses an approved name that resolves to a metadata address', async () => {
        for (const address of ['169.254.169.254', 'fd00:ec2::254', 'fe80::1']) {
            const { request, fetchImpl } = setup({ approved: [HOST], addresses: ['192.168.1.20', address] });
            expect((await request({ url: `${HOST}/` })).error, address).toMatch(/not allowed/);
            expect(fetchImpl).not.toHaveBeenCalled();
        }
    });

    it('does not follow a redirect away from the approved origin', async () => {
        for (const location of ['http://llm.lan:9999/', 'https://huggingface.co/', 'http://169.254.169.254/', 'http://localhost:11434/']) {
            const { request, fetchImpl } = setup({ approved: [HOST], fetchImpl: vi.fn(async () => new Response(null, { status: 307, headers: { location } })) });
            expect((await request({ url: `${HOST}/`, method: 'POST', body: {}, headers })).error, location).toMatch(/not allowed/);
            expect(fetchImpl).toHaveBeenCalledTimes(1);
        }
    });

    it('leaves the image and import routes closed', async () => {
        const { call, fetchImpl } = setup({ approved: [HOST, 'https://llm.example.com'] });
        expect((await call('proxy-image', PAGE, `${HOST}/a.png`)).success).toBe(false);
        expect((await call('proxy-image', PAGE, 'https://llm.example.com/a.png')).success).toBe(false);
        expect((await call('proxy-import-url', PAGE, `${HOST}/a.csv`)).success).toBe(false);
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('refuses callers that are not our page', async () => {
        const { call, fetchImpl } = setup({ approved: [HOST] });
        expect(await call('proxy-request', { senderFrame: { url: 'https://evil.example/' } }, { url: HOST })).toMatchObject({ success: false });
        expect(fetchImpl).not.toHaveBeenCalled();
    });
});
