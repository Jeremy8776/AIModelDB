/**
 * Reads the custom headers of an AI provider from the form, and finds the ones that would
 * never be sent.
 *
 * This only decides what the screen shows. The main process decides what is sent
 * (electron/header-rules.js), and customHeaders.test.js checks that both agree.
 */
const BLOCKED_HEADERS = new Set([
  'accept-charset', 'accept-encoding', 'access-control-request-headers', 'access-control-request-method',
  'connection', 'content-length', 'cookie', 'cookie2', 'date', 'dnt', 'expect', 'host', 'keep-alive', 'origin',
  'referer', 'set-cookie', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'via',
  'x-http-method', 'x-http-method-override', 'x-method-override',
]);
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/;
const HEADER_VALUE = /^[\t\x20-\x7e\x80-\xff]*$/;
export const MAX_HEADERS = 20;
const MAX_VALUE_CHARS = 8192;

/** The headers typed as JSON, or null when they are not an object of strings. */
export function parseHeaders(json: string): Record<string, string> | null {
  if (!json.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return Object.values(parsed).every(value => typeof value === 'string') ? parsed as Record<string, string> : null;
  } catch {
    return null;
  }
}

function isSendable(name: string, value: string): boolean {
  const lower = name.toLowerCase();
  return HEADER_NAME.test(name) && !BLOCKED_HEADERS.has(lower) && !/^(?:proxy-|sec-)/.test(lower)
    && value.length <= MAX_VALUE_CHARS && HEADER_VALUE.test(value.trim());
}

/** Names of the headers the app would leave out, including those over the limit. */
export function refusedHeaders(headers: Record<string, string>): string[] {
  let kept = 0;
  return Object.entries(headers).filter(([name, value]) => !isSendable(name, value) || ++kept > MAX_HEADERS).map(([name]) => name);
}
