import { describe, expect, it, vi } from 'vitest';
import { translateText, validateTranslateUrl } from '../electron/translate.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

describe('translateText', () => {
  it('posts the text to the pinned host and joins the translated sentences', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(json({ sentences: [{ trans: 'Hello ' }, { translit: 'x' }, { trans: 'world' }] }));
    await expect(translateText('你好世界', 'en', { fetchImpl })).resolves.toBe('Hello world');

    const [url, init] = fetchImpl.mock.calls[0];
    expect(new URL(url).hostname).toBe('translate.google.com');
    expect(init.method).toBe('POST');
    expect(new URLSearchParams(init.body).get('q')).toBe('你好世界');
    expect(new URLSearchParams(init.body).get('tl')).toBe('en');
    expect(Object.keys(init.headers).map((h) => h.toLowerCase())).toEqual(['content-type']);
  });

  it('refuses a redirect to another host', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }));
    await expect(translateText('你好', 'en', { fetchImpl })).rejects.toThrow(/not allowed/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('fails on an error status or an unexpected reply', async () => {
    await expect(translateText('你好', 'en', { fetchImpl: vi.fn().mockResolvedValueOnce(json({}, 429)) })).rejects.toThrow(/429/);
    await expect(translateText('你好', 'en', { fetchImpl: vi.fn().mockResolvedValueOnce(json({ nope: true })) })).rejects.toThrow(/not understood/);
  });
});

describe('validateTranslateUrl', () => {
  it('accepts only https on the translate host', () => {
    expect(() => validateTranslateUrl('https://translate.google.com/translate_a/single')).not.toThrow();
    for (const bad of ['http://translate.google.com/', 'https://translate.google.com.evil.example/', 'https://user:pw@translate.google.com/']) {
      expect(() => validateTranslateUrl(bad), bad).toThrow(/not allowed/);
    }
  });
});
