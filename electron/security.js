/**
 * URL and request validation for the Electron main process.
 *
 * Everything the renderer asks the main process to fetch or open passes
 * through here first. Hosts are matched exactly (no suffix matching), https is
 * required and private address space is rejected via net-guard. Two exceptions,
 * both for proxy-request only: local Ollama on its default port, and origins the
 * user approved in a native dialog (custom-origins.js).
 */
const { cleanHeaders } = require('./header-rules');
const { isPrivateHost, isNeverApprovableHost, normaliseHost } = require('./net-guard');

const ALLOWED_PROXY_HOSTS = new Set([
    'api.anthropic.com', 'api.github.com', 'api.openai.com', 'api.mistral.ai',
    'api.groq.com', 'api.x.ai', 'api.cerebras.ai', 'api.perplexity.ai',
    'api.together.xyz', 'api.fireworks.ai', 'api.deepinfra.com',
    'api.deepseek.com', 'api.cohere.com', 'generativelanguage.googleapis.com',
    'artificialanalysis.ai', 'civitai.com',
    'civitasbay.org', 'github.com', 'huggingface.co', 'raw.githubusercontent.com',
    'registry.modelcontextprotocol.io', 'registry.npmjs.org', 'ollama.com', 'openrouter.ai',
    'pypi.org', 'glama.ai', 'integrate.api.nvidia.com', 'registry.smithery.ai', 'crates.io', 'www.googleapis.com', 'openmodeldb.info',
    'www.kaggle.com', 'api.replicate.com', 'datasets-server.huggingface.co', 'desktop.docker.com',
    'hub.docker.com', 'api.apify.com', 'www.skillsdirectory.com', 'agentskills.to',
    'www.pulsemcp.com', 'api.catalog.azureml.ms', 'bedrock.us-east-1.amazonaws.com',
]);

const ALLOWED_IMAGE_HOSTS = new Set([
    'civitasbay.org', 'civitai.com', 'image.civitai.com', 'huggingface.co', 'raw.githubusercontent.com',
]);

// A locally running Ollama is the one plain-http, loopback destination we allow.
const OLLAMA_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const OLLAMA_PORT = '11434';

const ALLOWED_METHODS = new Set(['GET', 'POST']);

function parseHttpsUrl(rawUrl) {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'https:') throw new Error('URL protocol is not allowed');
    if (parsed.username || parsed.password) throw new Error('URL credentials are not allowed');
    if (isPrivateHost(parsed.hostname)) throw new Error('URL host is not allowed');
    return parsed;
}

function isLocalOllama(parsed) {
    return parsed.protocol === 'http:'
        && !parsed.username && !parsed.password
        && parsed.port === OLLAMA_PORT
        && OLLAMA_LOOPBACK_HOSTS.has(normaliseHost(parsed.hostname));
}

/**
 * A link to open in the user's own browser, or null. http and https only, the same rule as
 * isHttpUrl in src/utils/external-links.ts: when the two differ, a link shows but does nothing.
 */
function validateExternalUrl(rawUrl) {
    try {
        const parsed = new URL(String(rawUrl || ''));
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    } catch {
        return null;
    }
    return null;
}

/**
 * The exact origin (scheme + host + port) of an AI address the user may be asked to approve.
 * Throws when it can never be approved: another scheme, credentials in the URL, or a
 * link-local or cloud metadata address. Private and loopback addresses are fine here,
 * because nothing is reachable until the user clicks Allow.
 */
function approvableOrigin(rawUrl) {
    let parsed;
    try {
        parsed = new URL(String(rawUrl || ''));
    } catch {
        throw new Error('The address is not a valid URL');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('URL protocol is not allowed');
    if (parsed.username || parsed.password) throw new Error('URL credentials are not allowed');
    if (isNeverApprovableHost(parsed.hostname)) throw new Error('URL host is not allowed');
    return parsed.origin;
}

/** Which rule lets this URL through: 'fixed' host list, local 'ollama', or null. */
function fixedScope(rawUrl) {
    const raw = new URL(String(rawUrl || ''));
    if (isLocalOllama(raw)) return 'ollama';
    return ALLOWED_PROXY_HOSTS.has(parseHttpsUrl(rawUrl).hostname.toLowerCase()) ? 'fixed' : null;
}

/** True when the proxy already allows this URL without the user's approval. */
function isFixedProxyUrl(rawUrl) {
    try {
        return fixedScope(rawUrl) !== null;
    } catch {
        return false;
    }
}

/**
 * Throws unless the request may be sent. `isApproved(origin)` looks up the user's approved
 * list; without it only the fixed rules apply. The returned `scope` says which rule matched
 * ('fixed', 'ollama' or 'custom'); redirectValidator needs it. Headers outside the known list
 * are kept for 'custom' only (header-rules.js).
 */
function validateProxyRequest({ url, method = 'GET', headers = {}, body = null }, { isApproved = () => false } = {}) {
    let scope = null;
    let refusal = new Error('URL host is not allowed');
    try {
        scope = fixedScope(url);
    } catch (error) {
        refusal = error;
    }
    const parsed = new URL(String(url || ''));
    if (!scope) {
        let origin = null;
        try { origin = approvableOrigin(url); } catch { /* refused below */ }
        if (!origin || !isApproved(origin)) throw refusal;
        scope = 'custom';
    }

    const normalizedMethod = String(method || 'GET').toUpperCase();
    if (!ALLOWED_METHODS.has(normalizedMethod)) throw new Error('HTTP method is not allowed');

    const safeHeaders = cleanHeaders(headers, { allowExtra: scope === 'custom' });
    return { url: parsed.toString(), method: normalizedMethod, headers: safeHeaders, body, scope };
}

/**
 * `validate` for safeFetch on a checked request. A request to a fixed host may be redirected
 * to other fixed hosts only, never to local Ollama or an approved address. Ollama and
 * approved addresses may redirect within their own origin only.
 */
function redirectValidator(request, options) {
    const { origin } = new URL(request.url);
    return (url) => {
        const next = validateProxyRequest({ url, method: request.method }, options);
        const allowed = request.scope === 'fixed' ? next.scope === 'fixed' : new URL(next.url).origin === origin;
        if (!allowed) throw new Error('Redirect to another address is not allowed');
        return next.url;
    };
}

function validateImageUrl(rawUrl) {
    const parsed = parseHttpsUrl(rawUrl);
    if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) throw new Error('Image host is not allowed');
    return parsed.toString();
}

/** User-supplied import URLs: any public https host. */
function validateImportUrl(rawUrl) {
    return parseHttpsUrl(rawUrl).toString();
}

/**
 * Only our own pages may call privileged IPC: the packaged file:// app, or the
 * Vite dev server in development. Rejects frames navigated to anything else.
 */
function isTrustedSenderUrl(rawUrl, { isDev = false } = {}) {
    try {
        const parsed = new URL(String(rawUrl || ''));
        if (parsed.protocol === 'file:') return true;
        return isDev && parsed.origin === 'http://localhost:5173';
    } catch {
        return false;
    }
}

module.exports = {
    ALLOWED_PROXY_HOSTS,
    approvableOrigin,
    isFixedProxyUrl,
    isPrivateHost,
    isTrustedSenderUrl,
    redirectValidator,
    validateExternalUrl,
    validateImageUrl,
    validateImportUrl,
    validateProxyRequest,
};
