/**
 * Localhost-only Streamable HTTP transport for the MCP server, plus the OAuth
 * endpoints that let a client connect with one click (./oauth.js).
 *
 * POST /mcp answers each JSON-RPC message with a single JSON body (no SSE
 * stream: the server never pushes messages). Other methods on /mcp get 405.
 *
 * Security invariants (this port is reachable by every process on the machine,
 * and by web pages through DNS rebinding):
 * - Binds to 127.0.0.1 only.
 * - The Host header must name the loopback address, which defeats DNS rebinding.
 * - Any request carrying an Origin header is refused. MCP clients are not
 *   browsers, and the one browser step (/authorize) is a top-level navigation,
 *   which sends no Origin.
 * - /mcp needs `Authorization: Bearer <token>`: the static token from Settings,
 *   the own token of an agent set up with Connect, or an OAuth access token.
 *   All are compared via hashes in constant time.
 *   The token decides the caller ({ id, name }) handed to `handle`, which is
 *   how per-connection access (read-only or read-write) is enforced.
 * - Bodies over MAX_BODY_BYTES are refused before parsing.
 */

const http = require('http');
const crypto = require('crypto');
const { OAuthError } = require('./oauth');

const HOST = '127.0.0.1';
/** The caller for the static token from Settings (manual config). */
const STATIC_CALLER = Object.freeze({ id: 'static', name: 'Static token' });
const MAX_BODY_BYTES = 1024 * 1024;
const MCP_PATH = '/mcp';
const OAUTH_PATHS = new Set([
    '/.well-known/oauth-protected-resource',
    '/.well-known/oauth-protected-resource/mcp',
    '/.well-known/oauth-authorization-server',
    '/register',
    '/authorize',
    '/token',
]);

function tokensMatch(given, expected) {
    if (typeof given !== 'string' || typeof expected !== 'string' || expected.length === 0) return false;
    const a = crypto.createHash('sha256').update(given).digest();
    const b = crypto.createHash('sha256').update(expected).digest();
    return crypto.timingSafeEqual(a, b);
}

function isLoopbackHost(hostHeader, port) {
    if (typeof hostHeader !== 'string') return false;
    const allowed = [`127.0.0.1:${port}`, `localhost:${port}`];
    return allowed.includes(hostHeader.toLowerCase());
}

const bearerOf = (headers) => {
    const auth = headers.authorization || '';
    return auth.startsWith('Bearer ') ? auth.slice('Bearer '.length).trim() : '';
};

/**
 * Decide whether a request may go further. Pure, so it is unit-tested.
 * @param {{ port: number, isValidToken: (token: string) => boolean }} options
 * @returns {{ ok: true, route: 'mcp' | 'oauth' } | { ok: false, status: number, message: string }}
 */
function checkRequest({ method, url, headers }, { port, isValidToken }) {
    const pathname = (url || '').split('?')[0];
    const route = pathname === MCP_PATH ? 'mcp' : OAUTH_PATHS.has(pathname) ? 'oauth' : null;
    if (!route) return { ok: false, status: 404, message: 'Not found' };
    if (headers.origin !== undefined) return { ok: false, status: 403, message: 'Browser requests are not allowed' };
    if (!isLoopbackHost(headers.host, port)) return { ok: false, status: 403, message: 'Host not allowed' };
    if (route === 'oauth') return { ok: true, route };
    if (!isValidToken(bearerOf(headers))) return { ok: false, status: 401, message: 'Missing or wrong bearer token' };
    if (method !== 'POST') return { ok: false, status: 405, message: 'Only POST is supported' };
    return { ok: true, route };
}

function sendJson(res, status, body, extraHeaders = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders });
    res.end(JSON.stringify(body));
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function sendPage(res, status, title, message) {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
    res.end(`<!doctype html><meta charset="utf-8"><title>${escapeHtml(title)}</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1 style="font-size:1.25rem">${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p></body>`);
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
                // Stop reading but keep the socket: it also carries the 413
                // reply, which is sent with Connection: close.
                req.removeAllListeners('data');
                req.pause();
                reject(Object.assign(new Error('Body too large'), { status: 413 }));
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}

/** Token and register bodies may be form-encoded or JSON; either way the result is a plain object. */
function parseFormOrJson(raw, contentType) {
    if (!(contentType || '').includes('application/json')) return Object.fromEntries(new URLSearchParams(raw));
    const body = JSON.parse(raw || '{}');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Body must be a JSON object or a form.');
    return body;
}

const TOO_LARGE = { Connection: 'close' };
const SESSION_HEADER = 'mcp-session-id';

/**
 * @param {{
 *   port: number,
 *   getToken: () => string,
 *   agentForToken?: (token: string) => { id: string, name: string } | null,
 *   handle: (message: unknown, caller: { id: string, name: string }, sessionId: string | null) => Promise<object|null>,
 *   oauth: ReturnType<import('./oauth').createOAuthServer>,
 *   askConsent: (clientName: string, clientId: string, redirectUri: string) => Promise<boolean>,
 * }} options
 */
function createMcpHttpServer({ port, getToken, agentForToken = () => null, handle, oauth, askConsent }) {
    /** Who holds this bearer token: the static-token connection, a connected agent, an OAuth client, or nobody. */
    const identify = (given) => {
        if (tokensMatch(given, getToken())) return STATIC_CALLER;
        const agent = agentForToken(given);
        if (agent) return agent;
        const client = oauth.clientForToken(given);
        return client ? { id: client.clientId, name: client.clientName } : null;
    };
    const isValidToken = (given) => identify(given) !== null;

    async function handleOAuth(req, res, pathname, baseUrl) {
        const meta = oauth.metadata(baseUrl);
        if (pathname.startsWith('/.well-known/oauth-protected-resource')) return sendJson(res, 200, meta.resource);
        if (pathname === '/.well-known/oauth-authorization-server') return sendJson(res, 200, meta.authorizationServer);

        if (pathname === '/authorize') {
            if (req.method !== 'GET') return sendPage(res, 405, 'Not allowed', 'Use GET.');
            const params = Object.fromEntries(new URL(req.url, baseUrl).searchParams);
            let prompt;
            try {
                prompt = oauth.checkAuthorize(params);
            } catch (error) {
                return sendPage(res, 400, 'AI Model DB could not connect this app', error.message);
            }
            const allowed = await askConsent(prompt.clientName, params.client_id, prompt.redirectUri);
            const location = allowed ? oauth.approve(params) : oauth.denyRedirect(params);
            res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
            return res.end();
        }

        if (req.method !== 'POST') return sendJson(res, 405, { error: 'invalid_request', error_description: 'Use POST.' }, { Allow: 'POST' });
        let body;
        try {
            body = parseFormOrJson(await readBody(req), req.headers['content-type']);
        } catch (error) {
            if (error && error.status === 413) return sendJson(res, 413, { error: 'invalid_request', error_description: 'Body too large.' }, TOO_LARGE);
            return sendJson(res, 400, { error: 'invalid_request', error_description: 'Body must be a JSON object or a form.' });
        }
        try {
            if (pathname === '/register') return sendJson(res, 201, oauth.register(body));
            return sendJson(res, 200, oauth.token(body));
        } catch (error) {
            if (error instanceof OAuthError) return sendJson(res, error.status, { error: error.code, error_description: error.message });
            throw error;
        }
    }

    const server = http.createServer(async (req, res) => {
        try {
            const verdict = checkRequest(req, { port, isValidToken });
            if (!verdict.ok) {
                const extra = {};
                if (verdict.status === 405) extra.Allow = 'POST';
                if (verdict.status === 401) {
                    extra['WWW-Authenticate'] = `Bearer resource_metadata="http://${req.headers.host}/.well-known/oauth-protected-resource"`;
                }
                sendJson(res, verdict.status, { error: verdict.message }, extra);
                return;
            }
            const pathname = req.url.split('?')[0];
            if (verdict.route === 'oauth') {
                await handleOAuth(req, res, pathname, `http://${req.headers.host}`);
                return;
            }

            let message;
            try {
                message = JSON.parse(await readBody(req));
            } catch (error) {
                const tooLarge = error && error.status === 413;
                sendJson(res, tooLarge ? 413 : 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: tooLarge ? 'Body too large' : 'Parse error' } }, tooLarge ? TOO_LARGE : {});
                return;
            }
            // Identify again after the read: a token revoked or rotated while
            // the body was arriving is refused, never served as another caller.
            const caller = identify(bearerOf(req.headers));
            if (!caller) {
                sendJson(res, 401, { error: 'Missing or wrong bearer token' });
                return;
            }
            // A session id lets per-connection facts (MCP Apps support) differ
            // between two agents that share one token.
            const isInitialize = message && !Array.isArray(message) && message.method === 'initialize';
            const given = req.headers[SESSION_HEADER];
            const sessionId = isInitialize ? crypto.randomUUID() : (typeof given === 'string' && given.length <= 100 ? given : null);
            const response = await handle(message, caller, sessionId);
            const sessionHeader = isInitialize ? { 'Mcp-Session-Id': sessionId } : {};
            if (response === null) res.writeHead(202, sessionHeader).end();
            else sendJson(res, 200, response, sessionHeader);
        } catch (error) {
            console.error('[MCP] Request failed:', error);
            if (!res.headersSent) sendJson(res, 500, { error: 'Internal error' });
            else res.end();
        }
    });

    return {
        start: () => new Promise((resolve, reject) => {
            server.once('error', reject);
            server.listen(port, HOST, () => {
                server.off('error', reject);
                // Without a listener a later server error (EMFILE on accept, say)
                // would throw in the main process and close the app.
                server.on('error', (error) => console.error('[MCP] Server error:', error));
                resolve();
            });
        }),
        stop: () => new Promise((resolve) => {
            if (!server.listening) { resolve(); return; }
            server.close(() => resolve());
            server.closeAllConnections?.();
        }),
        get listening() { return server.listening; },
    };
}

module.exports = { createMcpHttpServer, checkRequest, tokensMatch, HOST, MCP_PATH, MAX_BODY_BYTES, STATIC_CALLER };
