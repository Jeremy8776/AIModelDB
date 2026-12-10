/**
 * Runs each proxy route shape against a real local upstream, so a change in
 * http-proxy-middleware's path or hook handling fails here and not in use.
 */
import http from 'http';
import express from 'express';
import { vi } from 'vitest';
import { createApiProxy, redactPath, PROXY_USER_AGENT } from '../api-proxy.js';

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const close = (server) => new Promise((resolve) => server.close(resolve));

describe('createApiProxy', () => {
    let upstream;
    let upstreamPort;
    let appServer;
    let base;

    beforeAll(async () => {
        vi.spyOn(console, 'log').mockImplementation(() => { });
        vi.spyOn(console, 'error').mockImplementation(() => { });

        // Echoes what the upstream received.
        upstream = http.createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ url: req.url, method: req.method, headers: req.headers }));
        });
        upstreamPort = await listen(upstream);
        const target = `http://127.0.0.1:${upstreamPort}`;

        const app = express();
        app.use('/aa-api', ...createApiProxy('/aa-api', target, { to: '/api' }, ['x-api-key']));
        app.use('/github-web', ...createApiProxy('/github-web', target, { to: '' }));
        app.use('/dead-api', ...createApiProxy('/dead-api', 'http://127.0.0.1:1', { to: '' }));
        appServer = http.createServer(app);
        base = `http://127.0.0.1:${await listen(appServer)}`;
    });

    afterAll(async () => {
        await close(appServer);
        await close(upstream);
        vi.restoreAllMocks();
    });

    it('replaces the mount prefix with the rewrite target and keeps the query', async () => {
        const body = await (await fetch(`${base}/aa-api/v2/models?page=2`)).json();
        expect(body.url).toBe('/api/v2/models?page=2');
    });

    it('drops the mount prefix when the rewrite target is empty', async () => {
        const body = await (await fetch(`${base}/github-web/owner/repo`)).json();
        expect(body.url).toBe('/owner/repo');
    });

    it('forwards only the credential headers the route lists', async () => {
        const res = await fetch(`${base}/aa-api/models`, {
            headers: { 'x-api-key': 'test-key', authorization: 'Bearer test-token', cookie: 'session=test' },
        });
        const { headers } = await res.json();
        expect(headers['x-api-key']).toBe('test-key');
        expect(headers.authorization).toBeUndefined();
        expect(headers.cookie).toBeUndefined();
    });

    it('forwards no credentials on a route that lists none', async () => {
        const res = await fetch(`${base}/github-web/x`, {
            headers: { 'x-api-key': 'test-key', authorization: 'Bearer test-token' },
        });
        const { headers } = await res.json();
        expect(headers['x-api-key']).toBeUndefined();
        expect(headers.authorization).toBeUndefined();
    });

    it('sets the proxy user agent and the upstream host', async () => {
        const { headers } = await (await fetch(`${base}/github-web/x`)).json();
        expect(headers['user-agent']).toBe(PROXY_USER_AGENT);
        expect(headers.host).toBe(`127.0.0.1:${upstreamPort}`);
    });

    it('forces a JSON content type on POST', async () => {
        const res = await fetch(`${base}/aa-api/query`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' });
        const body = await res.json();
        expect(body.method).toBe('POST');
        expect(body.headers['content-type']).toBe('application/json');
    });

    it('answers 504 with a JSON body when the upstream cannot be reached', async () => {
        const res = await fetch(`${base}/dead-api/x`);
        expect(res.status).toBe(504);
        expect(await res.json()).toMatchObject({ error: 'proxy_error', route: '/dead-api' });
    });

    it('logs the path without its query string', async () => {
        console.log.mockClear();
        await fetch(`${base}/aa-api/models?api_key=secret-value`);
        const logged = console.log.mock.calls.map((call) => call.join(' ')).join('\n');
        expect(logged).toContain('/api/models?<redacted>');
        expect(logged).not.toContain('secret-value');
    });
});

describe('redactPath', () => {
    it('hides the query string', () => {
        expect(redactPath('/api/models?key=abc')).toBe('/api/models?<redacted>');
        expect(redactPath('/api/models')).toBe('/api/models');
        expect(redactPath('')).toBe('/');
    });
});
