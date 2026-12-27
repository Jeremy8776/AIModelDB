import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProviderCfg } from '../../../types';
import { globalRateLimiter } from '../../rateLimiter';
import { callProvider, callProviderLLM, callProviderText } from './provider-calls';
import { kindFromMessage, kindFromStatus } from './provider-error';

const cfg: ProviderCfg = { enabled: true, apiKey: 'k-test', model: 'gpt-6-luna' };
const answer = (content: string, finish_reason = 'stop') => ({ success: true, status: 200, data: { choices: [{ message: { content }, finish_reason }] } });

const proxyRequest = vi.fn();
const proxyCancel = vi.fn();

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => { });
    vi.spyOn(globalRateLimiter, 'waitForSlot').mockResolvedValue();
    proxyRequest.mockReset();
    proxyCancel.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('electronAPI', { proxyRequest, proxyCancel });
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const ask = (signal?: AbortSignal) => callProviderText('openai', cfg, 'SYS', 'USER', { signal });

describe('callProviderText', () => {
    it('sends a long-running request with an id', async () => {
        proxyRequest.mockResolvedValue(answer('hello'));
        await expect(ask()).resolves.toBe('hello');
        expect(proxyRequest).toHaveBeenCalledWith(expect.objectContaining({ method: 'POST', longRunning: true, requestId: expect.any(String) }));
    });

    it('stops the request in the main process when aborted', async () => {
        proxyRequest.mockReturnValue(new Promise(() => { }));
        const controller = new AbortController();
        const call = ask(controller.signal);
        const failed = expect(call).rejects.toMatchObject({ name: 'AbortError' });
        await vi.advanceTimersByTimeAsync(0);
        controller.abort();
        await failed;
        expect(proxyCancel).toHaveBeenCalledWith(proxyRequest.mock.calls[0][0].requestId);
        expect(proxyRequest).toHaveBeenCalledTimes(1);
    });

    it('waits as long as the provider asks, then tries again', async () => {
        proxyRequest.mockResolvedValueOnce({ success: false, status: 429, error: 'Request failed: 429', retryAfter: 7 }).mockResolvedValueOnce(answer('ok'));
        const call = ask();
        await vi.advanceTimersByTimeAsync(6_900);
        expect(proxyRequest).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(200);
        await expect(call).resolves.toBe('ok');
    });

    it('tries again after "Request timed out", the words the main process uses', async () => {
        proxyRequest.mockResolvedValueOnce({ success: false, error: 'Request timed out after 295s' }).mockResolvedValueOnce(answer('ok'));
        const call = ask();
        await vi.advanceTimersByTimeAsync(2_000);
        await expect(call).resolves.toBe('ok');
    });

    it.each([
        [{ status: 401, errorBody: 'bad key' }, 'auth'],
        [{ status: 404, errorBody: 'The model `x` does not exist' }, 'model-missing'],
        [{ status: 429, errorBody: 'insufficient_quota' }, 'payment'],
        [{ error: 'URL host is not allowed' }, 'blocked-host'],
    ])('does not repeat a request that cannot succeed: %o', async (failure, kind) => {
        proxyRequest.mockResolvedValue({ success: false, error: 'Request failed', ...failure });
        await expect(ask()).rejects.toMatchObject({ kind });
        expect(proxyRequest).toHaveBeenCalledTimes(1);
    });

    it('fails on a cut-off answer instead of passing on half of it', async () => {
        proxyRequest.mockResolvedValue(answer('{"a": 1', 'length'));
        await expect(ask()).rejects.toMatchObject({ kind: 'truncated' });
    });

    it('needs a key for a cloud provider and none for Ollama', async () => {
        await expect(callProviderText('openai', { enabled: true }, 's', 'u')).rejects.toMatchObject({ kind: 'no-key' });
        proxyRequest.mockResolvedValue({ success: true, data: { message: { content: 'local' }, done_reason: 'stop' } });
        await expect(callProviderText('ollama', { enabled: true, model: 'qwen3' }, 's', 'u')).resolves.toBe('local');
    });
});

describe('callProviderLLM', () => {
    it('unwraps a list and drops empty records', async () => {
        proxyRequest.mockResolvedValue(answer('{"models":[{"id":"a"},{}]}'));
        await expect(callProviderLLM('openai', cfg, 'Return JSON', 'u')).resolves.toEqual([{ id: 'a' }]);
    });

    it('fails on an answer that is not JSON', async () => {
        proxyRequest.mockResolvedValue(answer('Sorry'));
        await expect(callProviderLLM('openai', cfg, 'Return JSON', 'u')).rejects.toMatchObject({ kind: 'bad-reply' });
    });
});

it('reads OpenRouter prices, which are per token and written as text', async () => {
    proxyRequest.mockResolvedValue({ success: true, data: { data: [
        { id: 'a/b', pricing: { prompt: '0.0000001', completion: '0.0000005' } },
        { id: 'openrouter/auto', pricing: { prompt: '-1', completion: '-1' } },
    ] } });
    const models = await callProvider('openrouter', cfg);
    expect(models[0].price?.input).toBeCloseTo(0.1);
    expect(models[0].price?.output).toBeCloseTo(0.5);
    expect(models[1]).toEqual({ id: 'openrouter/auto' });
});

it('sorts failures by status and by message', () => {
    expect([403, 408, 500, 529, 422].map(status => kindFromStatus(status))).toEqual(['forbidden', 'timeout', 'server', 'server', 'http']);
    expect(['timeout', 'timed out', 'fetch failed'].map(kindFromMessage)).toEqual(['timeout', 'timeout', 'network']);
});
