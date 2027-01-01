/**
 * The one HTTP path for every data source fetcher.
 *
 * In Electron a request goes through the main process, which holds the host allowlist and is
 * not bound by CORS. Elsewhere it is a plain fetch, through the proxy paths of the dev server where one
 * exists. Callers always pass the real upstream URL.
 *
 * Invariants:
 * - A failure throws SourceHttpError with a message fit for the user. Header values, bodies
 *   and query strings never reach the message, because they can hold keys.
 * - Cancelling throws an AbortError and stops the request, in both environments.
 * - `nextUrl` (the rel="next" page) stays on the host that was asked, because the caller will
 *   send the same headers there.
 */

import { useProxy } from '../config';

export interface SourceRequest {
    headers?: Record<string, string>;
    signal?: AbortSignal;
    /** Sent as JSON with POST. For the few APIs that take their search in the body. */
    body?: object;
}

export interface SourcePage<T> {
    data: T;
    nextUrl?: string;
}

/** `retryAfter` is in seconds, when the server gave one. */
export class SourceHttpError extends Error {
    readonly status?: number;
    readonly retryAfter?: number;

    constructor(message: string, details: { status?: number; retryAfter?: number } = {}) {
        super(message);
        this.name = 'SourceHttpError';
        this.status = details.status;
        this.retryAfter = details.retryAfter;
    }
}

/** Upstream prefixes that the dev server proxies (vite.config.mts). */
const PROXY_PATHS: [upstream: string, path: string][] = [
    ['https://artificialanalysis.ai/api/', '/aa-api/'],
    ['https://huggingface.co/api/', '/huggingface-api/'],
    ['https://civitai.com/api/v1/', '/civitai-api/'],
    ['https://api.github.com/', '/github-api/'],
];

const KEY_HEADERS = new Set(['authorization', 'x-api-key', 'x-goog-api-key']);

let requestCounter = 0;

export const isAbortError = (err: unknown): boolean =>
    typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError';

const abortError = () => new DOMException('Request cancelled', 'AbortError');

export function throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) throw abortError();
}

/** Waits, but stops at once with an AbortError when the user cancels. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(abortError());
        const onAbort = () => { clearTimeout(timer); reject(abortError()); };
        const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
        signal?.addEventListener('abort', onAbort, { once: true });
    });
}

/**
 * Runs a request again once when the server says how long to wait, and the wait is short.
 * A longer wait is left to the caller, which keeps what it has and reports the limit.
 */
export async function withRateLimitRetry<T>(run: () => Promise<T>, signal?: AbortSignal, maxWaitSeconds = 60): Promise<T> {
    try {
        return await run();
    } catch (err) {
        const wait = err instanceof SourceHttpError && (err.status === 429 || err.status === 403) ? err.retryAfter : undefined;
        if (wait === undefined || wait > maxWaitSeconds) throw err;
        await sleep(wait * 1000, signal);
        return run();
    }
}

/**
 * Runs a read again when the server does not answer in time. For servers that now and then
 * leave one request open for ever and answer the next one at once. `run` must use the signal
 * it is given. Keep withRateLimitRetry outside this, because its wait is not a stall.
 */
export async function withStallRetry<T>(
    run: (signal: AbortSignal) => Promise<T>, host: string, signal?: AbortSignal, limitMs = 15_000, tries = 3
): Promise<T> {
    for (let attempt = 1; ; attempt++) {
        throwIfAborted(signal);
        const controller = new AbortController();
        let stalled = false;
        const cancel = () => controller.abort();
        const timer = setTimeout(() => { stalled = true; controller.abort(); }, limitMs);
        signal?.addEventListener('abort', cancel, { once: true });
        try {
            return await run(controller.signal);
        } catch (err) {
            if (!stalled || signal?.aborted) throw err;
            if (attempt >= tries) throw new SourceHttpError(`${host} did not answer in time.`);
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', cancel);
        }
    }
}

/** The whole message for a 451, for code that has only the text of an error. Keep in step with httpError. */
export const REGION_BLOCK_MESSAGE = /^\S+ is not available in your region \(451\)\.$/;

function httpError(url: string, status: number, sentKey: boolean, retryAfter?: number): SourceHttpError {
    const host = new URL(url).host;
    const wait = retryAfter ? ` Try again in ${retryAfter < 120 ? `${retryAfter} s` : `${Math.ceil(retryAfter / 60)} min`}.` : '';
    let message: string;
    if (status === 429 || (status === 403 && (retryAfter !== undefined || (host === 'api.github.com' && !sentKey)))) {
        message = `${host} is limiting requests (${status}).${wait}`;
        if (host === 'api.github.com' && !sentKey) message += ' A GitHub token raises the limit.';
    } else if (status === 401 || status === 403) {
        message = sentKey ? `${host} rejected the API key (${status}).` : `${host} refused the request (${status}).`;
    } else if (status === 451) {
        message = `${host} is not available in your region (451).`;
    } else if (status === 404 || status === 410) {
        message = `${host} no longer has this address (${status}).`;
    } else if (status >= 500) {
        message = `${host} has a server problem (${status}).${wait}`;
    } else {
        message = `${host} answered with an error (${status}).`;
    }
    return new SourceHttpError(message, { status, retryAfter });
}

/** The same rules as retryAfterSeconds in electron/proxy-response.js. */
function parseRetryAfter(headers: Headers): number | undefined {
    const raw = headers.get('retry-after');
    if (!raw) {
        const reset = Number(headers.get('x-ratelimit-reset'));
        return headers.get('x-ratelimit-remaining') === '0' && reset > 1e9 ? Math.max(0, Math.ceil(reset - Date.now() / 1000)) : undefined;
    }
    if (/^\d+$/.test(raw.trim())) return Number(raw);
    const at = Date.parse(raw);
    return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

/** The rel="next" target of a Link header, when it stays on the same host. */
export function nextFromLinkHeader(link: string | null, requestUrl: string): string | undefined {
    for (const [, target, params] of (link || '').matchAll(/<([^<>]*)>([^<]*)/g)) {
        if (!/;\s*rel\s*=\s*"?next"?/i.test(params)) continue;
        try {
            const next = new URL(target, requestUrl);
            return next.origin === new URL(requestUrl).origin ? next.toString() : undefined;
        } catch {
            return undefined;
        }
    }
    return undefined;
}

async function viaElectron(url: string, { headers = {}, signal, body }: SourceRequest, sentKey: boolean): Promise<SourcePage<unknown>> {
    const api = window.electronAPI!;
    const requestId = `source-${Date.now()}-${++requestCounter}`;
    let onAbort: (() => void) | undefined;
    const cancelled = new Promise<never>((_, reject) => {
        onAbort = () => {
            void api.proxyCancel?.(requestId);
            reject(abortError());
        };
        signal?.addEventListener('abort', onAbort, { once: true });
    });
    try {
        const res = await Promise.race([api.proxyRequest({ method: body ? 'POST' : 'GET', url, headers, requestId, ...(body && { body }) }), cancelled]);
        if (!res.success) {
            if (res.status) throw httpError(url, res.status, sentKey, res.retryAfter);
            throw new SourceHttpError(res.error || `No answer from ${new URL(url).host}.`);
        }
        return { data: res.data, nextUrl: res.nextUrl };
    } finally {
        if (onAbort) signal?.removeEventListener('abort', onAbort);
    }
}

async function viaFetch(url: string, { headers = {}, signal, body }: SourceRequest, sentKey: boolean): Promise<SourcePage<string>> {
    const proxied = useProxy ? PROXY_PATHS.find(([upstream]) => url.startsWith(upstream)) : undefined;
    const target = proxied ? proxied[1] + url.slice(proxied[0].length) : url;
    let response: Response;
    try {
        response = await fetch(target, { headers, signal, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
    } catch (err) {
        if (isAbortError(err)) throw err;
        throw new SourceHttpError(`Could not reach ${new URL(url).host}.`);
    }
    if (!response.ok) {
        throw httpError(url, response.status, sentKey, parseRetryAfter(response.headers));
    }
    return { data: await response.text(), nextUrl: nextFromLinkHeader(response.headers.get('link'), url) };
}

async function request(url: string, options: SourceRequest): Promise<SourcePage<unknown>> {
    throwIfAborted(options.signal);
    const sentKey = Object.keys(options.headers || {}).some(name => KEY_HEADERS.has(name.toLowerCase()));
    return typeof window !== 'undefined' && window.electronAPI?.proxyRequest
        ? viaElectron(url, options, sentKey)
        : viaFetch(url, options, sentKey);
}

/** GET a JSON document (POST when there is a `body`), with the address of the next page when the API sends one. */
export async function fetchSourcePage<T>(url: string, options: SourceRequest = {}): Promise<SourcePage<T>> {
    const headers = { Accept: 'application/json', ...(options.body && { 'Content-Type': 'application/json' }), ...options.headers };
    const { data, nextUrl } = await request(url, { ...options, headers });
    if (typeof data !== 'string') return { data: data as T, nextUrl };
    try {
        return { data: JSON.parse(data) as T, nextUrl };
    } catch {
        // The parser's own message quotes the body.
        throw new SourceHttpError(`${new URL(url).host} did not answer with valid JSON.`);
    }
}

export async function fetchSourceJson<T>(url: string, options: SourceRequest = {}): Promise<T> {
    return (await fetchSourcePage<T>(url, options)).data;
}

/** GET a text document (HTML, README, RSS). */
export async function fetchSourceText(url: string, options: SourceRequest = {}): Promise<string> {
    const { data } = await request(url, options);
    return typeof data === 'string' ? data : JSON.stringify(data);
}
