import { describe, expect, it } from 'vitest';
import { mapSmitheryServer } from './smithery';
import { isMCPCrate, mapCrateToMCPServer } from './crates';
import { parseAwesomeMCPReadme } from './awesome-mcp';
import { mapReferenceServer } from './reference-servers';
import { gitHubServerId } from './_shared';

describe('gitHubServerId', () => {
    it('builds the shared io.github id, or null for other hosts', () => {
        expect(gitHubServerId('https://github.com/Owner/Repo.git')).toBe('io.github.owner/repo');
        expect(gitHubServerId('https://gitlab.com/owner/repo')).toBeNull();
        expect(gitHubServerId(null)).toBeNull();
    });
});

describe('mapSmitheryServer', () => {
    it('maps verified flag, use count and listing url', () => {
        const server = mapSmitheryServer({
            qualifiedName: '@Acme/Search', displayName: 'Acme Search', verified: true, useCount: 4200, remote: true,
            createdAt: '2025-09-05T18:07:47.018Z',
        });
        expect(server.id).toBe('ai.smithery/@acme/search');
        expect(server.name).toBe('Acme Search');
        expect(server.directoryVerified).toBe(true);
        expect(server.namespaceVerified).toBe(false);
        expect(server.downloads).toBe(4200);
        expect(server.tags).toContain('remote');
        expect(server.websiteUrl).toBe('https://smithery.ai/server/@Acme/Search');
    });
});

describe('crates.io mapping', () => {
    it('keeps only crates that name MCP', () => {
        expect(isMCPCrate({ name: 'rust-mcp-server' })).toBe(true);
        expect(isMCPCrate({ name: 'tool', description: 'A Model Context Protocol server for Postgres' })).toBe(true);
        expect(isMCPCrate({ name: 'mcproto', description: 'Minecraft protocol' })).toBe(false);
    });

    it('always uses its own io.crates id, never the claimed repository id', () => {
        const withRepo = mapCrateToMCPServer({
            name: 'mcp-server-foo', repository: 'https://github.com/acme/foo', max_stable_version: '1.2.0', downloads: 99,
        });
        expect(withRepo.id).toBe('io.crates/mcp-server-foo');
        expect(withRepo.version).toBe('1.2.0');
        expect(withRepo.packages?.[0]).toMatchObject({ identifier: 'mcp-server-foo', runtimeHint: 'binary' });
        expect(mapCrateToMCPServer({ name: 'Mcp-Bar' }).id).toBe('io.crates/mcp-bar');
    });
});

describe('parseAwesomeMCPReadme', () => {
    const readme = [
        '## Legend',
        '- [not/a-server](https://github.com/not/a-server) - legend bullet, must be skipped',
        '## Server Implementations',
        '### 🔗 <a name="aggregators"></a>Aggregators',
        '- [1mcp/agent](https://github.com/1mcp-app/agent) 📇 ☁️ 🏠 - Aggregates multiple MCP servers into one.',
        '- [acme/tool](https://github.com/acme/tool) [![acme MCP server](https://glama.ai/x/badges/score.svg)](https://glama.ai/x) 🎖️ 🐍 - Official Acme server.',
        '- [acme/tool](https://github.com/acme/tool) 🐍 - Duplicate, must be skipped.',
        '- [Docs site](https://example.com/docs) - Not a GitHub repo.',
        '### 🗄️ <a name="databases"></a>Databases',
        '- [db/pg-mcp](https://github.com/db/pg-mcp) 🦀 🏠 – Postgres access.',
        '## Frameworks',
        '- [fw/kit](https://github.com/fw/kit) - a framework, outside the server section',
    ].join('\n');

    it('reads only GitHub bullets inside the server section, once each', () => {
        const servers = parseAwesomeMCPReadme(readme);
        expect(servers.map(s => s.id)).toEqual(['io.github.1mcp-app/agent', 'io.github.acme/tool', 'io.github.db/pg-mcp']);
    });

    it('extracts name, description, category and legend tags, and drops badges', () => {
        const [agent, tool, pg] = parseAwesomeMCPReadme(readme);
        expect(agent.name).toBe('agent');
        expect(agent.description).toBe('Aggregates multiple MCP servers into one.');
        expect(agent.tags).toEqual(['aggregators', 'typescript', 'cloud', 'local']);
        expect(tool.description).toBe('Official Acme server.');
        expect(tool.tags).toEqual(['aggregators', 'official', 'python']);
        expect(pg.tags).toEqual(['databases', 'rust', 'local']);
        expect(pg.description).toBe('Postgres access.');
    });
});

describe('mapReferenceServer', () => {
    it('gives each folder of the shared repository its own id', () => {
        const server = mapReferenceServer({ name: 'filesystem', path: 'src/filesystem', type: 'dir' });
        expect(server.id).toBe('io.github.modelcontextprotocol/servers-filesystem');
        expect(server.repository?.url).toBe('https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem');
        expect(server.tags).toContain('reference');
    });
});
