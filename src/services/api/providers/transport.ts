/**
 * Sends one AI provider request, through the Electron main process when there is one.
 *
 * Aborting rejects at once with an AbortError and also stops the request in the main
 * process, so the provider is not left working (and billing) on an answer nobody reads.
 * Only temporary failures are tried again, after the wait the provider asked for.
 */
import { raceAbort } from "../../sync/syncSession";
import { ProviderError, kindFromMessage, kindFromStatus } from "./provider-error";
import type { ProviderRequest } from "./request-builder";

const MAX_ATTEMPTS = 3;
/** A long call that ran out of time may already have been billed, so it gets one more try only. */
const MAX_TIMEOUT_ATTEMPTS = 2;
const MAX_BACKOFF_S = 10;
/** Asked to wait longer than this, give up and let the user decide. */
const MAX_RETRY_AFTER_S = 60;

export interface SendOptions {
    /** Name for error messages. */
    provider: string;
    signal?: AbortSignal;
}

const pause = (ms: number, signal?: AbortSignal) =>
    raceAbort(new Promise<void>(resolve => { setTimeout(resolve, ms); }), signal);

async function sendOnce(request: ProviderRequest, { provider, signal }: SendOptions): Promise<unknown> {
    const { url, method, headers, body, model } = request;
    const api = typeof window === 'undefined' ? undefined : window.electronAPI;

    if (!api?.proxyRequest) {
        let response: Response;
        try {
            response = await fetch(url, { method, headers, body: body && JSON.stringify(body), signal });
        } catch (error) {
            if (signal?.aborted) throw error;
            throw new ProviderError('network', { provider, model });
        }
        if (response.ok) return response.json();
        // The text is not redacted here, so it only decides the kind and is not shown.
        const text = await response.text().catch(() => '');
        throw new ProviderError(kindFromStatus(response.status, text), { provider, model, status: response.status });
    }

    const requestId = crypto.randomUUID();
    let result: Awaited<ReturnType<typeof api.proxyRequest>>;
    try {
        result = await raceAbort(
            api.proxyRequest({ url, method, headers, body, requestId, longRunning: method === 'POST' }),
            signal
        );
    } catch (error) {
        if (!signal?.aborted) throw new ProviderError('network', { provider, model });
        api.proxyCancel?.(requestId).catch(() => undefined); // it may have finished already
        throw error;
    }
    if (result.success) return result.data;

    const { status, error = '', errorBody, retryAfter } = result;
    const kind = status ? kindFromStatus(status, errorBody) : kindFromMessage(error);
    throw new ProviderError(kind, { provider, model, status, retryAfter, detail: errorBody ?? (status ? undefined : error) });
}

export async function sendProviderRequest(request: ProviderRequest, options: SendOptions): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
        options.signal?.throwIfAborted();
        try {
            return await sendOnce(request, options);
        } catch (error) {
            if (!(error instanceof ProviderError) || !error.temporary) throw error;
            const { retryAfter } = error.info;
            const limit = error.kind === 'timeout' ? MAX_TIMEOUT_ATTEMPTS : MAX_ATTEMPTS;
            if (attempt >= limit || (retryAfter ?? 0) > MAX_RETRY_AFTER_S) throw error;
            const seconds = retryAfter ?? Math.min(2 ** (attempt - 1), MAX_BACKOFF_S);
            console.warn(`[${options.provider}] ${error.kind}, trying again in ${seconds}s (${attempt}/${limit})`);
            await pause(seconds * 1000, options.signal);
        }
    }
}
