/**
 * OAuth 2.1 authorisation server for the local MCP endpoint ("one-click SSO").
 *
 * Follows the MCP authorization spec: protected-resource and
 * authorization-server metadata, dynamic client registration, authorization
 * code with PKCE (S256 only), and refresh tokens. An MCP client given only the
 * URL gets a 401 pointing at the metadata, registers itself, and opens the
 * user's browser at /authorize. The app then asks the user once (Allow / Deny);
 * on Allow the browser is redirected back to the client with a code.
 *
 * Invariants:
 * - Redirect URIs must be loopback http or a non-web app scheme (cursor://,
 *   vscode://). Remote https callbacks are refused: a cloud service cannot reach
 *   127.0.0.1 anyway, and refusing them stops a web page phishing a grant.
 * - Codes are single use and expire after CODE_TTL_MS. Refresh tokens expire
 *   after REFRESH_TTL_S; a client is listed while its refresh token lives.
 * - [::1] is checked with brackets: WHATWG URL keeps them in hostname.
 * - Only SHA-256 hashes of access and refresh tokens are kept, in memory and
 *   in the persisted state.
 * - Grants past their refresh expiry are dropped on load, on register and on issue, so stale
 *   clients (which Settings does not list) cannot use up MAX_CLIENTS.
 * - revokeAll() drops every client and grant.
 */

const crypto = require('crypto');
const { plainName } = require('./record-text');

const CODE_TTL_MS = 5 * 60 * 1000;
const ACCESS_TTL_S = 30 * 24 * 60 * 60;
// A client unused for this long must sign in again. Until then it stays in the
// Settings list, so the user can still make it read-only or revoke it.
const REFRESH_TTL_S = 90 * 24 * 60 * 60;
const MAX_CLIENTS = 50;

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('base64url');

// Web and script schemes are never a native app's callback.
const BLOCKED_REDIRECT_SCHEMES = new Set(['https:', 'javascript:', 'vbscript:', 'data:', 'file:', 'blob:', 'about:', 'ftp:', 'ws:', 'wss:']);

function isAllowedRedirectUri(uri) {
    let url;
    try { url = new URL(uri); } catch { return false; }
    if (url.protocol === 'http:') return url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]';
    if (BLOCKED_REDIRECT_SCHEMES.has(url.protocol)) return false;
    return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol); // app scheme, e.g. cursor:, vscode:
}

function pkceMatches(verifier, challenge) {
    if (typeof verifier !== 'string' || verifier.length < 43 || verifier.length > 128) return false;
    const computed = crypto.createHash('sha256').update(verifier).digest('base64url');
    const a = Buffer.from(computed);
    const b = Buffer.from(String(challenge));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

class OAuthError extends Error {
    constructor(code, description, status = 400) {
        super(description);
        this.code = code;
        this.status = status;
    }
}

/**
 * @param {{ state?: object, onChange?: (state: object) => void, now?: () => number }} options
 * state is the persisted form: { clients: {[id]: client}, grants: {[accessHash]: grant} }
 */
function createOAuthServer({ state = {}, onChange = () => {}, now = () => Date.now() } = {}) {
    const clients = new Map(Object.entries(state.clients || {}));
    const grants = new Map(Object.entries(state.grants || {})); // key: access token hash
    const codes = new Map(); // in memory only

    // Grants saved before refresh expiry existed count from when they were issued.
    const refreshExpiry = (grant) => grant.refreshExpiresAt ?? ((grant.issuedAt ?? 0) + REFRESH_TTL_S * 1000);

    function pruneExpired() {
        for (const [hash, grant] of grants) if (refreshExpiry(grant) < now()) grants.delete(hash);
        for (const [code, entry] of codes) if (entry.expiresAt < now()) codes.delete(code);
    }
    pruneExpired(); // saved with the next change

    const persist = () => onChange({ clients: Object.fromEntries(clients), grants: Object.fromEntries(grants) });

    function metadata(baseUrl) {
        return {
            resource: {
                resource: `${baseUrl}/mcp`,
                authorization_servers: [baseUrl],
                bearer_methods_supported: ['header'],
                resource_name: 'AI Model DB',
            },
            authorizationServer: {
                issuer: baseUrl,
                authorization_endpoint: `${baseUrl}/authorize`,
                token_endpoint: `${baseUrl}/token`,
                registration_endpoint: `${baseUrl}/register`,
                response_types_supported: ['code'],
                grant_types_supported: ['authorization_code', 'refresh_token'],
                code_challenge_methods_supported: ['S256'],
                token_endpoint_auth_methods_supported: ['none'],
            },
        };
    }

    function register(body) {
        const redirectUris = body && Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
        if (redirectUris.length === 0 || redirectUris.length > 10 || !redirectUris.every(u => typeof u === 'string' && isAllowedRedirectUri(u))) {
            throw new OAuthError('invalid_redirect_uri', 'Redirect URIs must be loopback http or an app scheme.');
        }
        pruneExpired();
        if (clients.size >= MAX_CLIENTS) {
            // Drop the oldest client without grants, so a misbehaving client cannot fill the file.
            const idle = [...clients.entries()].find(([id]) => ![...grants.values()].some(g => g.clientId === id));
            if (!idle) throw new OAuthError('invalid_client_metadata', 'Too many registered clients. Revoke access in Settings first.');
            clients.delete(idle[0]);
        }
        const clientName = plainName(body.client_name, 'MCP client');
        const client = { clientId: randomToken(), clientName, redirectUris, createdAt: now() };
        clients.set(client.clientId, client);
        persist();
        return {
            client_id: client.clientId,
            client_name: clientName,
            redirect_uris: redirectUris,
            grant_types: ['authorization_code', 'refresh_token'],
            response_types: ['code'],
            token_endpoint_auth_method: 'none',
        };
    }

    /** Validates an /authorize request. Returns what the consent prompt needs. */
    function checkAuthorize(params) {
        const client = clients.get(params.client_id);
        if (!client) throw new OAuthError('invalid_client', 'Unknown client. Register first.');
        if (!client.redirectUris.includes(params.redirect_uri)) throw new OAuthError('invalid_request', 'redirect_uri was not registered.');
        if (params.response_type !== 'code') throw new OAuthError('unsupported_response_type', 'Only response_type=code is supported.');
        if (params.code_challenge_method !== 'S256' || typeof params.code_challenge !== 'string' || params.code_challenge.length < 43) {
            throw new OAuthError('invalid_request', 'PKCE with S256 is required.');
        }
        return { clientName: client.clientName, redirectUri: params.redirect_uri };
    }

    /** Called after the user clicked Allow. Returns the redirect URL carrying the code. */
    function approve(params) {
        checkAuthorize(params);
        const code = randomToken();
        codes.set(code, {
            clientId: params.client_id,
            redirectUri: params.redirect_uri,
            challenge: params.code_challenge,
            expiresAt: now() + CODE_TTL_MS,
        });
        const target = new URL(params.redirect_uri);
        target.searchParams.set('code', code);
        if (params.state) target.searchParams.set('state', params.state);
        return target.toString();
    }

    function denyRedirect(params) {
        const target = new URL(params.redirect_uri);
        target.searchParams.set('error', 'access_denied');
        if (params.state) target.searchParams.set('state', params.state);
        return target.toString();
    }

    function issue(clientId) {
        pruneExpired();
        const accessToken = randomToken();
        const refreshToken = randomToken();
        grants.set(sha256(accessToken), {
            clientId,
            refreshHash: sha256(refreshToken),
            expiresAt: now() + ACCESS_TTL_S * 1000,
            refreshExpiresAt: now() + REFRESH_TTL_S * 1000,
            issuedAt: now(),
        });
        persist();
        return { access_token: accessToken, token_type: 'Bearer', expires_in: ACCESS_TTL_S, refresh_token: refreshToken };
    }

    function token(body) {
        if (body.grant_type === 'authorization_code') {
            const entry = codes.get(body.code);
            codes.delete(body.code); // single use, even on failure
            if (!entry || entry.expiresAt < now()) throw new OAuthError('invalid_grant', 'Code is invalid or expired.');
            if (entry.clientId !== body.client_id || entry.redirectUri !== body.redirect_uri) throw new OAuthError('invalid_grant', 'Code was issued to another client.');
            if (!pkceMatches(body.code_verifier, entry.challenge)) throw new OAuthError('invalid_grant', 'PKCE verification failed.');
            return issue(entry.clientId);
        }
        if (body.grant_type === 'refresh_token') {
            const refreshHash = sha256(String(body.refresh_token || ''));
            const found = [...grants.entries()].find(([, g]) => g.refreshHash === refreshHash);
            if (!found || refreshExpiry(found[1]) < now() || (body.client_id && found[1].clientId !== body.client_id)) {
                throw new OAuthError('invalid_grant', 'Refresh token is invalid or expired.');
            }
            grants.delete(found[0]); // rotate
            return issue(found[1].clientId);
        }
        throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token.');
    }

    /** The client a live access token belongs to, or null. */
    function clientForToken(accessToken) {
        if (typeof accessToken !== 'string' || !accessToken) return null;
        const grant = grants.get(sha256(accessToken));
        if (!grant || grant.expiresAt < now()) return null;
        const client = clients.get(grant.clientId);
        return client ? { clientId: client.clientId, clientName: client.clientName } : null;
    }

    function verifyAccessToken(accessToken) {
        return clientForToken(accessToken) !== null;
    }

    /** Apps that can still get an access token (a live refresh token), for the Settings list. */
    function authorisedClients() {
        const live = new Set([...grants.values()].filter(g => refreshExpiry(g) >= now()).map(g => g.clientId));
        return [...clients.values()].filter(c => live.has(c.clientId)).map(c => ({ clientId: c.clientId, clientName: c.clientName }));
    }

    function revokeAll() {
        clients.clear();
        grants.clear();
        codes.clear();
        persist();
    }

    /** Drops one client and its grants (Settings > Agent Access > Revoke). */
    function revokeClient(clientId) {
        if (!clients.delete(clientId)) return false;
        for (const [hash, grant] of grants) if (grant.clientId === clientId) grants.delete(hash);
        persist();
        return true;
    }

    return { metadata, register, checkAuthorize, approve, denyRedirect, token, verifyAccessToken, clientForToken, authorisedClients, revokeClient, revokeAll };
}

module.exports = { createOAuthServer, OAuthError, isAllowedRedirectUri, pkceMatches };
