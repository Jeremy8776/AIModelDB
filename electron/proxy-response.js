/**
 * What the proxy tells the renderer about a response beyond its body: a safe piece of the
 * error text, Retry-After in seconds, and the next page of a paged API.
 *
 * Error bodies are written by other servers and some echo the key that was sent, so
 * errorSnippet redacts first and shortens second (a cut must never save half a key from
 * being recognised). It prefers to remove too much.
 */
const MAX_SNIPPET_CHARS = 1000;
const MIN_SECRET_CHARS = 6;
const HIDDEN = '[redacted]';
const SECRET_HEADERS = new Set(['authorization', 'x-api-key', 'x-goog-api-key']);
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

/** The secret values this request carried, so an echo is removed whatever it looks like. */
function sentSecrets({ url, headers }) {
    const values = [];
    for (const [name, value] of Object.entries(headers || {})) {
        if (!SECRET_HEADERS.has(name.toLowerCase())) continue;
        values.push(String(value), ...String(value).split(/\s+/).slice(1));
    }
    for (const [name, value] of new URL(url).searchParams) if (SECRET_PARAM.test(name)) values.push(value);
    return values.filter((value) => value.length >= MIN_SECRET_CHARS).sort((a, b) => b.length - a.length);
}

/** A short, redacted piece of an error body, or undefined when there is nothing to show. */
function errorSnippet(text, request) {
    let out = String(text || '');
    for (const secret of sentSecrets(request)) out = out.split(secret).join(HIDDEN);
    for (const pattern of KEY_PATTERNS) out = out.replace(pattern, HIDDEN);
    out = out.replace(NAMED_SECRET, `$1${HIDDEN}`).trim();
    return out ? out.slice(0, MAX_SNIPPET_CHARS) : undefined;
}

/** Retry-After as whole seconds. The header holds seconds or an HTTP date. */
function retryAfterSeconds(headers, now = Date.now()) {
    const raw = (headers.get('retry-after') || '').trim();
    if (!raw) return undefined;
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

module.exports = { errorSnippet, retryAfterSeconds, nextPageUrl, MAX_SNIPPET_CHARS };
