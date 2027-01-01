import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMCPServersFromPyPI, mapPyPIPackageToMCPServer, rankedServers } from './pypi';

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

describe('the PyPI ranking', () => {
    let status: Record<string, number>;
    beforeEach(() => {
        status = {};
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            if (url.includes('top-pypi-packages')) {
                return new Response(JSON.stringify({ rows: ['boto3', 'mcp', 'mcp-atlassian', 'windows-mcp', 'langchain-mcp-adapters'].map((project, i) => ({ project, download_count: 900 - i })) }));
            }
            const name = url.split('/').slice(-2)[0];
            return status[name] ? new Response('', { status: status[name] }) : new Response(JSON.stringify({ info: { name } }));
        }));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('reads the servers in it, most downloaded first, with their downloads', async () => {
        const servers = await fetchMCPServersFromPyPI();
        expect(servers.map(s => [s.name, s.downloads])).toEqual([['mcp-atlassian', 898], ['windows-mcp', 897]]);
    });

    it('leaves out libraries and names that only contain the letters', () => {
        const names = ['mcp-types', 'opentelemetry-instrumentation-mcp', 'fastapi-mcp', 'tcmcpy', 'postgres-mcp', 'awslabs-eks-mcp-server'];
        expect(rankedServers(names.map(project => ({ project, download_count: 1 }))).map(r => r.project)).toEqual(['postgres-mcp', 'awslabs-eks-mcp-server']);
    });

    it('reports a package that failed, and treats one that is gone as normal', async () => {
        const onWarning = vi.fn();
        status['windows-mcp'] = 404;
        expect(await fetchMCPServersFromPyPI({ onWarning })).toHaveLength(1);
        expect(onWarning).not.toHaveBeenCalled();
        status['windows-mcp'] = 503;
        expect(await fetchMCPServersFromPyPI({ onWarning })).toHaveLength(1);
        expect(onWarning.mock.calls[0][0]).toMatch(/1 of 2 requests failed/);
    });
});
