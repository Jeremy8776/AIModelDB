/**
 * Localhost-only Streamable HTTP transport for the MCP server.
 *
 * One endpoint, POST /mcp, answers each JSON-RPC message with a single JSON
 * body (no SSE stream: the server never pushes messages). GET and DELETE get
 * 405, which the spec allows for servers that offer no stream or sessions.
 *
 * Security invariants (this port is reachable by every process on the machine,
 * and by web pages through DNS rebinding):
 * - Binds to 127.0.0.1 only.
 * - Every request needs `Authorization: Bearer <token>`; compared in constant time.
 * - Any request carrying an Origin header is refused. Agents are not browsers,
 *   so a browser page is the only thing that sends one.
 * - The Host header must name the loopback address, which defeats DNS rebinding.
 * - Bodies over MAX_BODY_BYTES are refused before parsing.
 */

const http = require('http');
const crypto = require('crypto');

const HOST = '127.0.0.1';
const MAX_BODY_BYTES = 1024 * 1024;
const MCP_PATH = '/mcp';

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

function sendJson(res, status, body, extraHeaders = {}) {
    const payload = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders });
    res.end(payload);
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
                reject(Object.assign(new Error('Body too large'), { status: 413 }));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}

/**
 * Decide whether a request may reach the MCP handler. Pure, so it is unit-tested.
 * @returns {{ ok: true } | { ok: false, status: number, message: string }}
 */
function checkRequest({ method, url, headers }, { port, token }) {
    const pathname = (url || '').split('?')[0];
    if (pathname !== MCP_PATH) return { ok: false, status: 404, message: 'Not found' };
    if (headers.origin !== undefined) return { ok: false, status: 403, message: 'Browser requests are not allowed' };
    if (!isLoopbackHost(headers.host, port)) return { ok: false, status: 403, message: 'Host not allowed' };
    const auth = headers.authorization || '';
    const given = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length).trim() : '';
    if (!tokensMatch(given, token)) return { ok: false, status: 401, message: 'Missing or wrong bearer token' };
    if (method !== 'POST') return { ok: false, status: 405, message: 'Only POST is supported' };
    return { ok: true };
}

/**
 * @param {{ port: number, getToken: () => string, handle: (message: unknown) => Promise<object|null> }} options
 */
function createMcpHttpServer({ port, getToken, handle }) {
    const server = http.createServer(async (req, res) => {
        const verdict = checkRequest(req, { port, token: getToken() });
        if (!verdict.ok) {
            const extra = verdict.status === 405 ? { Allow: 'POST' } : verdict.status === 401 ? { 'WWW-Authenticate': 'Bearer' } : {};
            sendJson(res, verdict.status, { error: verdict.message }, extra);
            return;
        }
        let message;
        try {
            message = JSON.parse(await readBody(req));
        } catch (error) {
            const status = error && error.status === 413 ? 413 : 400;
            sendJson(res, status, { jsonrpc: '2.0', id: null, error: { code: -32700, message: status === 413 ? 'Body too large' : 'Parse error' } });
            return;
        }
        try {
            const response = await handle(message);
            if (response === null) {
                res.writeHead(202).end();
            } else {
                sendJson(res, 200, response);
            }
        } catch (error) {
            console.error('[MCP] Handler failed:', error);
            sendJson(res, 500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } });
        }
    });

    return {
        start: () => new Promise((resolve, reject) => {
            server.once('error', reject);
            server.listen(port, HOST, () => {
                server.off('error', reject);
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

module.exports = { createMcpHttpServer, checkRequest, tokensMatch, HOST, MCP_PATH, MAX_BODY_BYTES };
