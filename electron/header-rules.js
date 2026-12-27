/**
 * Which request headers the renderer may send through the proxy, and which of them are secret.
 *
 * Invariants:
 *  - KNOWN_HEADERS may go to every destination. Any other header is an extra. An extra goes
 *    only to an address the user approved (scope 'custom' in security.js).
 *  - BLOCKED_HEADERS are never sent, whatever the scope. They control the connection or say who
 *    is asking. The list follows the names a browser refuses to set, plus the method overrides,
 *    which would get around the GET and POST rule.
 *  - A bad name or value is left out before fetch sees it, because fetch repeats the value in
 *    its error text.
 *  - isSecretHeader calls every header secret unless it is on PLAIN_HEADERS, so a header nobody
 *    thought of is redacted, and dropped when a redirect changes origin.
 *
 * src/components/settings/api-config/customHeaders.ts gives the same answer in the form, and
 * customHeaders.test.js checks that both agree.
 */
const KNOWN_HEADERS = new Set([
    'accept',
    'anthropic-version',
    'authorization',
    'content-type',
    'user-agent',
    'x-api-key',
    'x-github-api-version',
    'x-goog-api-key',
]);

const PLAIN_HEADERS = new Set(['accept', 'anthropic-version', 'content-type', 'referer', 'user-agent', 'x-github-api-version']);

const BLOCKED_HEADERS = new Set([
    'accept-charset', 'accept-encoding', 'access-control-request-headers', 'access-control-request-method',
    'connection', 'content-length', 'cookie', 'cookie2', 'date', 'dnt', 'expect', 'host', 'keep-alive', 'origin',
    'referer', 'set-cookie', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'via',
    'x-http-method', 'x-http-method-override', 'x-method-override',
]);
const BLOCKED_PREFIX = /^(?:proxy-|sec-)/;

const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
// One line of printable Latin-1 text: what HTTP and fetch accept.
const HEADER_VALUE = /^[\t\x20-\x7e\x80-\xff]*$/;
const MAX_EXTRA_HEADERS = 20;
const MAX_NAME_CHARS = 100;
const MAX_VALUE_CHARS = 8192;

function isSendableHeader(name, value) {
    const lower = name.toLowerCase();
    return name.length <= MAX_NAME_CHARS && HEADER_NAME.test(name)
        && !BLOCKED_HEADERS.has(lower) && !BLOCKED_PREFIX.test(lower)
        && typeof value === 'string' && value.length <= MAX_VALUE_CHARS && HEADER_VALUE.test(value.trim());
}

/** The headers that may be sent. The others are left out without an error. */
function cleanHeaders(headers, { allowExtra = false } = {}) {
    const safe = {};
    let extras = 0;
    for (const [name, value] of Object.entries(headers || {})) {
        if (!isSendableHeader(name, value)) continue;
        if (!KNOWN_HEADERS.has(name.toLowerCase())) {
            if (!allowExtra || extras >= MAX_EXTRA_HEADERS) continue;
            extras++;
        }
        safe[name] = value.trim();
    }
    return safe;
}

const isSecretHeader = (name) => !PLAIN_HEADERS.has(name.toLowerCase());

module.exports = { cleanHeaders, isSecretHeader, isSendableHeader, MAX_EXTRA_HEADERS, MAX_VALUE_CHARS };
