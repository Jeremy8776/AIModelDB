/**
 * What the proxy tells the renderer about a response beyond its body: a safe piece of the
 * error text, Retry-After in seconds, and the next page of a paged API.
 *
 * Error bodies are written by other servers and some echo the key that was sent, so
 * errorSnippet redacts first and shortens second (a cut must never save half a key from
 * being recognised). It prefers to remove too much.
 */
const { isSecretHeader } = require('./header-rules');

const MAX_SNIPPET_CHARS = 1000;
const MIN_SECRET_CHARS = 6;
const HIDDEN = '[redacted]';
const SECRET_PARAM = /key|token|secret|auth/i;

const KEY_PATTERNS = [
    // "Bearer <token>", also when the server masks part of it with *.
    /\bBearer\s+[^\s"',<>]+/gi,
    // Known vendor prefixes: OpenAI, Anthropic, Groq, xAI, Hugging Face, GitHub, NVIDIA...
    /\b(?:sk|pk|rk|gsk|xai|hf|ghp|gho|ghs|ghu|github_pat|pplx|nvapi|csk|r8|fw|tgp|AKIA|AIza|ya29)[-_.]?[A-Za-z0-9_*.\u2026-]{8,}/g,
    /\beyJ[A-Za-z0-9_.-]{10,}/g, // JWT
    // Any long run of mixed letters and digits. Model names have hyphens or dots, so they stay.
    /(?=[A-Za-z0-9_]*\d)(?=[A-Za-z0-9_]*[A-Za-z])\b[A-Za-z0-9_]{24,}/g,
];
// api_key=..., "access_token": "...", password: ...
const NAMED_SECRET = /((?:api[-_ ]?key|(?:access|refresh|auth|id)[-_]?token|client[-_]?secret|secret|password|authorization)["']?\s*[:=]\s*["']?)[^\s"',&<>}]+/gi;

/**
 * The secret values this request carried, so an echo is removed whatever it looks like. A value
 * is also listed the way JSON writes it, because most error bodies are JSON.
 */
function sentSecrets({ url, headers }) {
    const values = [];
    for (const [name, value] of Object.entries(headers || {})) {
        if (!isSecretHeader(name)) continue;
        values.push(String(value), ...String(value).split(/\s+/).slice(1));
    }
    for (const [name, value] of new URL(url).searchParams) if (SECRET_PARAM.test(name)) values.push(value);
    return [...new Set(values.flatMap((value) => [value, JSON.stringify(value).slice(1, -1)]))]
        .filter(Boolean).sort((a, b) => b.length - a.length);
}

/** Replaces a secret everywhere. A very short one only as a whole word, or it would eat the message. */
function hideSecret(text, secret) {
    if (secret.length >= MIN_SECRET_CHARS) return text.split(secret).join(HIDDEN);
    const literal = secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return text.replace(new RegExp(`(?<![A-Za-z0-9])${literal}(?![A-Za-z0-9])`, 'g'), HIDDEN);
}

/** Removes everything that looks like a key or token. Also used for the log file (app-log.js). */
function redactSecrets(text) {
    let out = String(text || '');
    for (const pattern of KEY_PATTERNS) out = out.replace(pattern, HIDDEN);
    return out.replace(NAMED_SECRET, `$1${HIDDEN}`);
}

/** A short, redacted piece of an error body, or undefined when there is nothing to show. */
function errorSnippet(text, request) {
    let out = String(text || '');
    for (const secret of sentSecrets(request)) out = hideSecret(out, secret);
    out = redactSecrets(out).trim();
    return out ? out.slice(0, MAX_SNIPPET_CHARS) : undefined;
}

/**
 * How long to wait, in whole seconds. Retry-After holds seconds or an HTTP date. GitHub's main limit
 * has no Retry-After: there `x-ratelimit-reset` is the time in Unix seconds at which it opens again.
 */
function retryAfterSeconds(headers, now = Date.now()) {
    const raw = (headers.get('retry-after') || '').trim();
    if (!raw) {
        const reset = Number(headers.get('x-ratelimit-reset'));
        return headers.get('x-ratelimit-remaining') === '0' && reset > 1e9 ? Math.max(0, Math.ceil(reset - now / 1000)) : undefined;
    }
    if (/^\d+(\.\d+)?$/.test(raw)) return Math.ceil(Number(raw));
    const at = Date.parse(raw);
    return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - now) / 1000));
}

/**
 * The rel="next" target of a Link header, or undefined. `validate` throws for an address the
 * proxy would refuse. The target must also stay on the host the renderer asked for, because
 * it will send the same key there. `finalUrl` is where redirects ended.
 */
function nextPageUrl(headers, { requestUrl, finalUrl, validate }) {
    const link = headers.get('link') || '';
    for (const [, target, params] of link.matchAll(/<([^<>]*)>([^<]*)/g)) {
        const rel = params.match(/;\s*rel\s*=\s*(?:"([^"]*)"|([^\s;,]+))/i);
        if (!rel || !(rel[1] || rel[2]).toLowerCase().split(/\s+/).includes('next')) continue;
        try {
            const next = new URL(target, finalUrl);
            if (next.origin !== new URL(requestUrl).origin) return undefined;
            return validate(next.toString());
        } catch {
            return undefined;
        }
    }
    return undefined;
}

module.exports = { errorSnippet, redactSecrets, retryAfterSeconds, nextPageUrl, MAX_SNIPPET_CHARS };
