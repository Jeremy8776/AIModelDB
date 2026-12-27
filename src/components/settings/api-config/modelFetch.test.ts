import { describe, it, expect } from 'vitest';
import { resolveProtocol, buildModelListRequest, extractModels, normalizeModelList } from './modelFetch';

describe('resolveProtocol', () => {
  it('uses the saved protocol first', () => {
    expect(resolveProtocol('anthropic', 'my_proxy')).toBe('anthropic');
  });

  it('falls back to the provider key for the three native protocols', () => {
    expect(resolveProtocol(undefined, 'anthropic')).toBe('anthropic');
    expect(resolveProtocol(undefined, 'google')).toBe('google');
    expect(resolveProtocol(undefined, 'ollama')).toBe('ollama');
  });

  it('treats everything else, and "other", as OpenAI-compatible', () => {
    expect(resolveProtocol(undefined, 'deepseek')).toBe('openai');
    expect(resolveProtocol('other', 'my_proxy')).toBe('openai');
  });
});

describe('buildModelListRequest', () => {
  it('sends the Anthropic key and version as headers', () => {
    const request = buildModelListRequest('anthropic', 'https://api.anthropic.com/v1/', 'test-key');
    expect(request.url).toBe('https://api.anthropic.com/v1/models?limit=100');
    expect(request.headers['x-api-key']).toBe('test-key');
    expect(request.headers['anthropic-version']).toBe('2023-06-01');
    expect(request.headers['Authorization']).toBeUndefined();
  });

  it('sends the Google key as a header, never in the URL, where logs could pick it up', () => {
    const request = buildModelListRequest('google', 'https://generativelanguage.googleapis.com/v1beta', 'test-key');
    expect(request.url).toBe('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100');
    expect(request.headers['x-goog-api-key']).toBe('test-key');
    expect(request.headers['Authorization']).toBeUndefined();
  });

  it('calls the Ollama tags endpoint without a key', () => {
    expect(buildModelListRequest('ollama', 'http://127.0.0.1:11434', undefined).url).toBe('http://127.0.0.1:11434/api/tags');
  });

  it('uses a bearer token for OpenAI-compatible providers, only when there is a key', () => {
    expect(buildModelListRequest('openai', 'https://api.openai.com/v1', 'test-key').headers['Authorization']).toBe('Bearer test-key');
    expect(buildModelListRequest('openai', 'https://api.openai.com/v1', '').headers['Authorization']).toBeUndefined();
  });

  it('keeps custom headers', () => {
    const request = buildModelListRequest('openai', 'https://llm.example.com', 'k', { 'X-Org': 'acme' });
    expect(request.headers['X-Org']).toBe('acme');
    expect(request.headers['Content-Type']).toBe('application/json');
  });
});

describe('extractModels', () => {
  it('reads each protocol\'s response shape', () => {
    expect(extractModels('anthropic', { data: [{ id: 'a' }] })).toEqual([{ id: 'a' }]);
    expect(extractModels('google', { models: [{ name: 'models/g' }] })).toEqual([{ name: 'models/g' }]);
    expect(extractModels('ollama', { models: [{ name: 'llama3' }] })).toEqual([{ name: 'llama3' }]);
    expect(extractModels('openai', { data: [{ id: 'o' }] })).toEqual([{ id: 'o' }]);
    expect(extractModels('openai', [{ id: 'bare' }])).toEqual([{ id: 'bare' }]);
  });

  it('returns an empty list when the expected field is missing', () => {
    expect(extractModels('anthropic', {})).toEqual([]);
    expect(extractModels('ollama', {})).toEqual([]);
    expect(extractModels('openai', { models: [{ name: 'command-a' }] })).toEqual([{ name: 'command-a' }]);
  });
});

describe('normalizeModelList', () => {
  it('cleans ids, drops blanks, removes duplicates and sorts by label', () => {
    const list = normalizeModelList([
      { name: 'models/gemini-pro', displayName: 'Gemini Pro' },
      { id: 'claude', display_name: 'Claude' },
      { id: 'zeta' },
      { id: 'zeta' },
      { id: '' },
    ]);
    expect(list).toEqual([
      { value: 'claude', label: 'Claude' },
      { value: 'gemini-pro', label: 'Gemini Pro' },
      { value: 'zeta', label: 'zeta' },
    ]);
  });
});
