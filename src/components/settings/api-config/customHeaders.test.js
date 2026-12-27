import { describe, expect, it } from 'vitest';
import { cleanHeaders, MAX_EXTRA_HEADERS } from '../../../../electron/header-rules.js';
import { MAX_HEADERS, parseHeaders, refusedHeaders } from './customHeaders';

const kept = (headers) => Object.keys(cleanHeaders(headers, { allowExtra: true }));

describe('refusedHeaders', () => {
  it.each([
    'X-Custom-Auth', 'Organization', 'Authorization', 'User-Agent', 'X-Forwarded-For', 'x_y',
    'Accept-Charset', 'Accept-Encoding', 'Access-Control-Request-Headers', 'Access-Control-Request-Method', 'Connection',
    'Content-Length', 'Cookie', 'Cookie2', 'Date', 'DNT', 'Expect', 'HOST', 'Keep-Alive', 'Origin', 'Referer', 'Set-Cookie',
    'TE', 'Trailer', 'Transfer-Encoding', 'Upgrade', 'Via', 'X-HTTP-Method', 'X-HTTP-Method-Override', 'X-Method-Override',
    'Proxy-Authorization', 'Sec-Fetch-Mode', '', 'X Space', 'Schlüssel', 'X'.repeat(100), 'X'.repeat(101),
  ])('agrees with the main process about the name "%s"', name => {
    expect(refusedHeaders({ [name]: 'v' })).toEqual(kept({ [name]: 'v' }).length ? [] : [name]);
  });

  it.each(['', 'plain', ' trimmed\n', 'a\nb', 'a\r\nb', 'tab\there', 'a\0b', 'café', 'wide…', 'v'.repeat(8192), 'v'.repeat(8193)])(
    'agrees with the main process about value %#', value => {
      expect(refusedHeaders({ 'X-A': value })).toEqual(kept({ 'X-A': value }).length ? [] : ['X-A']);
    });

  it('names the headers over the limit', () => {
    const many = Object.fromEntries(Array.from({ length: MAX_HEADERS + 2 }, (_, i) => [`X-${i}`, 'v']));
    expect(MAX_HEADERS).toBe(MAX_EXTRA_HEADERS);
    expect(refusedHeaders(many)).toEqual(['X-20', 'X-21']);
    expect(kept(many)).toHaveLength(MAX_HEADERS);
  });
});

describe('parseHeaders', () => {
  it('reads an object of strings, and nothing else', () => {
    expect(parseHeaders(' ')).toEqual({});
    expect(parseHeaders('{"X-A":"1"}')).toEqual({ 'X-A': '1' });
    for (const bad of ['{', '[]', 'null', '"x"', '{"X-A":1}']) expect(parseHeaders(bad), bad).toBeNull();
  });
});
