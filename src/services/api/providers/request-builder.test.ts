import { describe, expect, it } from 'vitest';
import { API_PROVIDERS, isRetiredModel } from '../../../constants/apiProviders';
import type { ProviderCfg } from '../../../types';
import { DEFAULT_API_DIR, MODEL_OPTIONS } from '../config';
import { buildProviderRequest, ollamaContextSize, resolveModel } from './request-builder';
import { ProviderError } from './provider-error';

const build = (key: string, cfg: ProviderCfg, mode: 'text' | 'json' = 'text') =>
    buildProviderRequest(key, cfg, 'SYS', 'USER', 'k-test', mode);
const chat = [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'USER' }];

/** Provider key with the settings the app ships: address, auth header and body shape. */
const BUILT_IN: [string, { url: string; auth: [string, string]; body: Record<string, unknown> }][] = [
    ['openai', { url: 'https://api.openai.com/v1/chat/completions', auth: ['Authorization', 'Bearer k-test'], body: { model: 'gpt-6-luna', messages: chat } }],
    ['deepseek', { url: 'https://api.deepseek.com/v1/chat/completions', auth: ['Authorization', 'Bearer k-test'], body: { model: 'deepseek-flash', messages: chat } }],
    ['perplexity', { url: 'https://api.perplexity.ai/chat/completions', auth: ['Authorization', 'Bearer k-test'], body: { model: 'sonar', messages: chat } }],
    ['openrouter', { url: 'https://openrouter.ai/api/v1/chat/completions', auth: ['Authorization', 'Bearer k-test'], body: { model: 'openai/gpt-6-luna', messages: chat } }],
    ['cohere', { url: 'https://api.cohere.com/v2/chat', auth: ['Authorization', 'Bearer k-test'], body: { model: 'command-a-plus-05-2026', messages: chat, stream: false } }],
    ['anthropic', {
        url: 'https://api.anthropic.com/v1/messages', auth: ['x-api-key', 'k-test'],
        body: { model: 'claude-haiku-5-5', max_tokens: 16_000, system: 'SYS', messages: [chat[1]] },
    }],
    ['google', {
        url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', auth: ['x-goog-api-key', 'k-test'],
        body: { systemInstruction: { parts: [{ text: 'SYS' }] }, contents: [{ role: 'user', parts: [{ text: 'USER' }] }] },
    }],
];

describe('buildProviderRequest', () => {
    it.each(BUILT_IN)('%s with default settings', (key, expected) => {
        const request = build(key, DEFAULT_API_DIR[key]);
        expect(request.url).toBe(expected.url);
        expect(request.headers).toMatchObject({ [expected.auth[0]]: expected.auth[1] });
        expect(request.body).toEqual(expected.body);
    });

    it('covers every built-in provider', () => {
        expect([...BUILT_IN.map(([key]) => key), 'ollama'].sort()).toEqual(API_PROVIDERS.map(p => p.key).sort());
    });

    it('sends the same request when no base URL is saved', () => {
        for (const [key] of BUILT_IN) {
            expect(build(key, { ...DEFAULT_API_DIR[key], baseUrl: '' })).toEqual(build(key, DEFAULT_API_DIR[key]));
        }
    });

    it('never sends temperature', () => {
        for (const [key] of BUILT_IN) {
            for (const mode of ['text', 'json'] as const) {
                expect(JSON.stringify(build(key, DEFAULT_API_DIR[key], mode).body)).not.toContain('temperature');
            }
        }
    });

    it('asks for a chosen Ollama model, and refuses when none is chosen', () => {
        const request = build('ollama', { ...DEFAULT_API_DIR.ollama, model: 'qwen3:8b' }, 'json');
        expect(request.url).toBe('http://127.0.0.1:11434/api/chat');
        expect(request.body).toEqual({ model: 'qwen3:8b', messages: chat, stream: false, format: 'json', options: { num_ctx: 8192 } });
        expect(() => build('ollama', DEFAULT_API_DIR.ollama)).toThrow(expect.objectContaining({ kind: 'no-model' }));
    });

    const custom = (protocol: string, baseUrl: string): ProviderCfg =>
        ({ enabled: true, isCustom: true, name: 'Mine', model: 'my-model', protocol: protocol as ProviderCfg['protocol'], baseUrl });

    it.each([
        ['openai', 'https://llm.example.com/v1/', 'https://llm.example.com/v1/chat/completions', 'Authorization', 'messages'],
        ['other', 'https://llm.example.com/v1', 'https://llm.example.com/v1/chat/completions', 'Authorization', 'messages'],
        ['anthropic', 'https://llm.example.com/v1', 'https://llm.example.com/v1/messages', 'x-api-key', 'max_tokens'],
        ['anthropic', 'https://llm.example.com', 'https://llm.example.com/v1/messages', 'x-api-key', 'max_tokens'],
        ['google', 'https://llm.example.com/v1beta', 'https://llm.example.com/v1beta/models/my-model:generateContent', 'x-goog-api-key', 'contents'],
        ['ollama', 'http://192.168.1.5:11434/', 'http://192.168.1.5:11434/api/chat', 'Authorization', 'options'],
    ])('custom provider with the %s protocol at %s', (protocol, baseUrl, url, authHeader, bodyField) => {
        const request = build('mine', custom(protocol, baseUrl));
        expect(request.url).toBe(url);
        expect(request.headers).toHaveProperty(authHeader);
        expect(request.body).toHaveProperty(bodyField);
        expect(request.model).toBe('my-model');
    });

    it('does not send a custom OpenAI-type provider without an address to OpenAI', () => {
        expect(() => build('mine', custom('openai', ''))).toThrow(ProviderError);
    });

    it('lets the custom headers of the user replace ours, whatever the case', () => {
        const { headers } = build('mine', { ...custom('openai', 'https://x.example.com/v1'), headers: { authorization: 'Token abc' } });
        expect(headers).toMatchObject({ authorization: 'Token abc' });
        expect(headers).not.toHaveProperty('Authorization');
    });

    it('uses JSON mode only where it is known to work', () => {
        expect(build('openai', DEFAULT_API_DIR.openai, 'json').body).toHaveProperty('response_format');
        expect(build('perplexity', DEFAULT_API_DIR.perplexity, 'json').body).not.toHaveProperty('response_format');
        expect(build('mine', custom('openai', 'https://x.example.com/v1'), 'json').body).not.toHaveProperty('response_format');
    });

    it('grows the Ollama context with the prompt', () => {
        expect([1_000, 20_000, 60_000].map(ollamaContextSize)).toEqual([8_192, 16_384, 32_768]);
    });
});

describe('model list', () => {
    it('has a default for every cloud provider, taken from its own list and not retired', () => {
        for (const provider of API_PROVIDERS.filter(p => !p.isLocal)) {
            expect(provider.models.map(m => m.value)).toContain(provider.defaultModel);
            for (const model of provider.models) expect(isRetiredModel(provider.key, model.value)).toBe(false);
            expect(DEFAULT_API_DIR[provider.key].model).toBe(provider.defaultModel);
            expect(MODEL_OPTIONS[provider.key]).toBe(provider.models);
        }
    });

    it.each([
        ['anthropic', 'claude-3-5-sonnet'], ['anthropic', 'claude-3-5-sonnet-20240620'], ['google', 'gemini-1.5-flash'],
        ['cohere', 'command-r'], ['deepseek', 'deepseek-chat'], ['openai', 'gpt-4-turbo'],
    ])('replaces the retired %s model %s saved by an earlier version', (key, saved) => {
        const { model, replaced } = resolveModel(key, { ...DEFAULT_API_DIR[key], model: saved });
        expect(model).toBe(DEFAULT_API_DIR[key].model);
        expect(replaced).toBe(saved);
    });

    it('leaves current ids, unknown ids and other servers alone', () => {
        expect(resolveModel('cohere', { enabled: true, model: 'command-r-08-2024' })).toEqual({ model: 'command-r-08-2024' });
        expect(resolveModel('openai', { enabled: true, model: 'gpt-9-new' })).toEqual({ model: 'gpt-9-new' });
        expect(resolveModel('openai', { enabled: true, model: 'gpt-4', baseUrl: 'https://gateway.example.com/v1' })).toEqual({ model: 'gpt-4' });
    });

    it('retires a model on its announced day', () => {
        expect(isRetiredModel('openai', 'gpt-4o-mini', new Date('2027-01-13'))).toBe(false);
        expect(isRetiredModel('openai', 'gpt-4o-mini', new Date('2027-01-14'))).toBe(true);
    });
});
