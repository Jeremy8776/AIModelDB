/**
 * IPC handlers that fetch network resources on behalf of the renderer.
 *
 * proxy-request     allowlisted API hosts, local Ollama and user-approved origins, GET/POST
 * proxy-cancel      stops the proxy-request calls that carry a given requestId
 * proxy-image       allowlisted image hosts, returns a data: URL
 * proxy-import-url  any public https URL, for CSV/JSON/XLSX imports
 *
 * The three fetches go through safeFetch (per-hop revalidation, no blind redirects)
 * and readCapped (hard byte limits), and refuse callers that are not our own
 * page.
 */
const {
    isTrustedSenderUrl,
    redirectValidator,
    validateImageUrl,
    validateImportUrl,
    validateProxyRequest,
} = require('./security');
const { safeFetch, readCapped } = require('./safe-fetch');
const { isNeverApprovableAddress } = require('./net-guard');
const { errorSnippet, nextPageUrl, retryAfterSeconds } = require('./proxy-response');

const MAX_API_BYTES = 50 * 1024 * 1024;
const MAX_ERROR_BYTES = 256 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

// LLM calls answer in one piece (no streaming), and a local model may have to load first.
// Kept just under five minutes: Node's own fetch gives up at 300 s with a vaguer error.
const LONG_TIMEOUT_MS = 295 * 1000;
const DEFAULT_TIMEOUT_MS = 45 * 1000;
const MAX_REQUEST_ID_CHARS = 200;

const SAFE_IMAGE_MIMES = [
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/gif',
    'image/webp',
    'image/bmp',
    'image/tiff',
    'image/x-icon',
    'image/vnd.microsoft.icon',
];

/** The app's name on a request, unless the user set a User-Agent for their own provider. */
const withUserAgent = (headers, userAgent) =>
    Object.keys(headers || {}).some((name) => name.toLowerCase() === 'user-agent') ? headers : { ...headers, 'User-Agent': userAgent };

/** The body of an HTTP error, or '' when it is too large or breaks off. The status still counts. */
async function readErrorText(response) {
    try {
        return (await readCapped(response, MAX_ERROR_BYTES)).toString('utf8');
    } catch {
        return '';
    }
}

/**
 * @param {{ ipcMain: object, isDev: boolean, isApprovedOrigin?: (origin: string) => boolean,
 *   userAgent?: string, fetchImpl?: Function, lookup?: Function }} deps  userAgent is how the app names
 *   itself to every server. fetchImpl and lookup are for tests.
 */
function registerProxyHandlers({ ipcMain, isDev, isApprovedOrigin = () => false, userAgent = 'AIModelDB', fetchImpl, lookup }) {
    const inject = { ...(fetchImpl && { fetchImpl }), ...(lookup && { lookup }) };
    const trusted = (event) => isTrustedSenderUrl(event.senderFrame && event.senderFrame.url, { isDev });
    const denied = { success: false, error: 'Untrusted sender' };

    const originRule = { isApproved: isApprovedOrigin };
    // requestId -> controllers of the calls in progress. One id may cover several calls.
    const inFlight = new Map();

    function track(requestId, controller) {
        if (typeof requestId !== 'string' || !requestId || requestId.length > MAX_REQUEST_ID_CHARS) return () => {};
        const group = inFlight.get(requestId) || new Set();
        inFlight.set(requestId, group.add(controller));
        return () => {
            group.delete(controller);
            if (group.size === 0 && inFlight.get(requestId) === group) inFlight.delete(requestId);
        };
    }

    ipcMain.handle('proxy-cancel', (event, requestId) => {
        if (!trusted(event)) return;
        for (const controller of inFlight.get(requestId) || []) controller.abort();
    });

    ipcMain.handle('proxy-request', async (event, request) => {
        if (!trusted(event)) return denied;
        const { requestId, longRunning } = request || {};
        const controller = new AbortController();
        const untrack = track(requestId, controller);
        let timeoutMs = DEFAULT_TIMEOUT_MS;
        try {
            const safe = validateProxyRequest(request || {}, originRule);
            if (longRunning === true && safe.method === 'POST') timeoutMs = LONG_TIMEOUT_MS;
            if (isDev) {
                const parsed = new URL(safe.url);
                console.log(`[Proxy] ${safe.method} ${parsed.protocol}//${parsed.host}/<path-redacted>`);
            }
            const validateHop = redirectValidator(safe, originRule);
            let finalUrl = safe.url;
            const response = await safeFetch(safe.url, {
                ...inject,
                validate: (url) => { finalUrl = validateHop(url); return finalUrl; },
                timeoutMs,
                // An approved name may point at a private address, but never at a metadata service.
                resolveCheck: safe.scope === 'custom',
                isBlockedAddress: isNeverApprovableAddress,
                init: {
                    method: safe.method,
                    headers: withUserAgent(safe.headers, userAgent),
                    body: safe.body ? JSON.stringify(safe.body) : undefined,
                    signal: controller.signal,
                },
            });
            const { status, headers } = response;
            if (!response.ok) {
                const errorBody = errorSnippet(await readErrorText(response), safe);
                console.error(`[Proxy] Error ${status}: ${(errorBody || '').slice(0, 200)}`);
                return { success: false, status, error: `Request failed: ${status}`, errorBody, retryAfter: retryAfterSeconds(headers) };
            }
            const text = (await readCapped(response, MAX_API_BYTES)).toString('utf8');
            const contentType = headers.get('content-type') || '';
            return {
                success: true,
                status,
                data: contentType.includes('application/json') ? JSON.parse(text) : text,
                nextUrl: nextPageUrl(headers, {
                    requestUrl: safe.url,
                    finalUrl,
                    validate: (url) => validateProxyRequest({ url }, originRule).url,
                }),
            };
        } catch (error) {
            // A deadline that ends the body read arrives as a bare TimeoutError.
            const message = controller.signal.aborted ? 'Request cancelled'
                : error.name === 'TimeoutError' ? `Request timed out after ${timeoutMs / 1000}s`
                // The original text quotes the reply, and the reply may echo a secret.
                : error instanceof SyntaxError ? 'The reply is not valid JSON' : error.message;
            console.error('[Proxy] Request error:', message);
            return { success: false, error: message };
        } finally {
            untrack();
        }
    });

    ipcMain.handle('proxy-image', async (event, imageUrl) => {
        if (!trusted(event)) return denied;
        try {
            const response = await safeFetch(validateImageUrl(imageUrl), {
                ...inject,
                validate: validateImageUrl,
                init: {
                    headers: {
                        'User-Agent': userAgent,
                        'Accept': 'image/webp,image/apng,image/*,*/*;q=0.8',
                    },
                },
            });
            if (!response.ok) {
                if (isDev) console.error(`[ImageProxy] Failed: ${response.status}`);
                return { success: false, error: `HTTP ${response.status}` };
            }
            const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
            if (!SAFE_IMAGE_MIMES.includes(contentType)) {
                console.error(`[ImageProxy] Blocked unsafe content-type: ${contentType}`);
                return { success: false, error: `Unsafe image content-type: ${contentType}` };
            }
            const buffer = await readCapped(response, MAX_IMAGE_BYTES);
            return { success: true, dataUrl: `data:${contentType};base64,${buffer.toString('base64')}` };
        } catch (error) {
            console.error('[ImageProxy] Error:', error.message);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('proxy-import-url', async (event, targetUrl) => {
        if (!trusted(event)) return denied;
        try {
            const response = await safeFetch(validateImportUrl(targetUrl), {
                ...inject,
                validate: validateImportUrl,
                resolveCheck: true,
            });
            if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
            const buffer = await readCapped(response, MAX_IMPORT_BYTES);
            return { success: true, base64: buffer.toString('base64'), contentType: response.headers.get('content-type') };
        } catch (error) {
            console.error('[ImportProxy] Error:', error.message);
            return { success: false, error: error.message };
        }
    });
}

module.exports = { registerProxyHandlers };
