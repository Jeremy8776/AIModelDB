import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMCPServersFromPyPI, mapPyPIPackageToMCPServer, nextPyPINames } from './pypi';

describe('mapPyPIPackageToMCPServer', () => {
    it('maps PyPI metadata with package coordinates and repository identity', () => {
        const server = mapPyPIPackageToMCPServer({
            info: {
                name: 'mcp-server-demo',
                version: '1.2.3',
                summary: 'Demo MCP server',
                license_expression: 'MIT',
                keywords: 'mcp server demo',
                project_urls: { Repository: 'https://github.com/acme/mcp-server-demo' },
            },
            releases: {
                '1.2.3': [{ upload_time_iso_8601: '2026-01-02T03:04:05Z' }],
            },
        });

        expect(server.id).toBe('io.pypi.mcp-server-demo');
        expect(server.source).toBe('pypi');
        expect(server.packages?.[0]).toMatchObject({ registryType: 'pypi', identifier: 'mcp-server-demo' });
        expect(server.updatedAt).toBe('2026-01-02T03:04:05Z');
        expect(server.license?.name).toBe('MIT');
    });
});

describe('going through the whole PyPI list', () => {
    const NAMES = ['a', 'b', 'c', 'd', 'e'].map(letter => `mcp-server-${letter}`);
    let broken: Record<string, number>;

    beforeEach(() => {
        const stored = new Map<string, string>();
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => stored.get(key) ?? null,
            setItem: (key: string, value: string) => { stored.set(key, value); },
        });
        broken = {};
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            if (url.endsWith('/simple/')) return new Response(JSON.stringify({ projects: [...NAMES, 'requests'].map(name => ({ name })) }));
            const name = url.split('/').slice(-2)[0];
            return broken[name] ? new Response('', { status: broken[name] }) : new Response(JSON.stringify({ info: { name } }));
        }));
    });
    afterEach(() => vi.unstubAllGlobals());

    const sync = async (options = {}) =>
        (await fetchMCPServersFromPyPI({ maxPackages: 2, concurrency: 1, ...options })).map(s => s.name.slice(-1)).join('');

    it('reads the next names each time and goes round', async () => {
        expect([await sync(), await sync(), await sync(), await sync()]).toEqual(['ab', 'cd', 'ea', 'bc']);
    });

    it('is not thrown off by packages that were added or removed', () => {
        expect(nextPyPINames(['a', 'aa', 'c', 'd'], 'b', 2)).toEqual(['c', 'd']);
        expect(nextPyPINames(['a', 'b'], 'z', 5)).toEqual(['a', 'b']);
    });

    it('comes back to a package that failed, and reports it', async () => {
        broken['mcp-server-b'] = 503;
        const onWarning = vi.fn();
        expect(await sync({ onWarning })).toBe('a');
        expect(onWarning.mock.calls[0][0]).toMatch(/1 of 2 requests failed/);
        expect(await sync()).toBe('c'); // b fails again, first in line this time: go on
        broken = {};
        expect(await sync()).toBe('de');
    });

    it('treats a package that is gone as normal', async () => {
        broken['mcp-server-a'] = 404;
        const onWarning = vi.fn();
        expect(await sync({ onWarning })).toBe('b');
        expect(onWarning).not.toHaveBeenCalled();
    });

    it('does not move on after a cancelled sync', async () => {
        const controller = new AbortController();
        await expect(sync({ abortSignal: controller.signal, onPage: () => controller.abort() })).rejects.toMatchObject({ name: 'AbortError' });
        expect(await sync()).toBe('ab');
    });
});
