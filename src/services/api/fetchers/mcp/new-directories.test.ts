import { describe, expect, it } from 'vitest';
import { appendMCPServers } from '../../../../utils/entityMerge';
import { isMCPActor, mapApifyActor } from './apify';
import { mapDockerEntry } from './docker-catalog';
import { mapDockerHubRepository } from './docker-hub';
import { parseCloudflareReadme, parseMicrosoftReadme } from './vendor-readmes';

describe('Docker', () => {
    const brave = mapDockerEntry('brave', {
        type: 'server', title: 'Brave Search', image: 'mcp/brave-search@sha256:abc', upstream: 'https://github.com/brave/mcp/tree/main/x',
        secrets: [{ name: 'brave.api_key', env: 'BRAVE_API_KEY' }], metadata: { pulls: 7, category: 'search', tags: ['search'], license: 'MIT License' },
    });

    it('maps a signed image with its secrets by name only', () => {
        expect(brave).toMatchObject({ id: 'com.docker/mcp/brave-search', imageVerified: true, downloads: 7, tags: ['search'], repository: { url: 'https://github.com/brave/mcp' } });
        expect(brave.packages?.[0]).toMatchObject({ registryType: 'oci', identifier: 'mcp/brave-search', environmentVariables: [{ name: 'BRAVE_API_KEY', isSecret: true }] });
    });

    it('maps a remote server, and does not call another publisher\'s image signed', () => {
        const remote = mapDockerEntry('context7', { type: 'remote', remote: { transport_type: 'sse', url: 'https://x.test/sse', headers: { KEY: '${KEY}' } } });
        expect(remote.remotes).toEqual([{ type: 'sse', url: 'https://x.test/sse', headers: [{ name: 'KEY', isRequired: true, isSecret: true }] }]);
        expect(remote.imageVerified).toBe(false);
        expect(mapDockerEntry('x', { image: 'ghcr.io/acme/x:1.0' })).toMatchObject({ imageVerified: false, packages: [{ identifier: 'ghcr.io/acme/x' }] });
    });

    it('is one record with the Docker Hub entry of the same image', () => {
        const merged = appendMCPServers([brave], [mapDockerHubRepository({ name: 'brave-search', pull_count: 9 })]);
        expect(merged).toHaveLength(1);
        expect(merged[0].imageVerified).toBe(true);
    });
});

describe('Apify', () => {
    it('leaves out scrapers that only sit in the MCP category', () => {
        expect(isMCPActor({ id: '1', name: 'reddit-mcp', username: 'a', stats: { totalUsers: 5 } })).toBe(true);
        expect(isMCPActor({ id: '1', name: 'zillow', title: 'Zillow MCP Server', username: 'a', stats: { totalUsers: 9 } })).toBe(true);
        expect(isMCPActor({ id: '1', name: 'unused-mcp', username: 'a', stats: { totalUsers: 4 } })).toBe(false);
        expect(isMCPActor({ id: '1', name: 'mobile-de-scraper', title: 'Mobile.de Scraper', username: 'a', stats: { totalUsers: 9 } })).toBe(false);
    });

    it('maps users, not runs, to downloads', () => {
        expect(mapApifyActor({ id: '1', name: 'x-mcp', username: 'Acme', stats: { totalUsers: 3, totalRuns: 900 } })).toMatchObject({ id: 'com.apify/acme/x-mcp', downloads: 3 });
    });
});

describe('vendor READMEs', () => {
    it('reads the Cloudflare table', () => {
        const servers = parseCloudflareReadme([
            '| Server Name | Description | Server URL |', '| --- | --- | --- |',
            '| [**Cloudflare API MCP Server (recommended)**](https://github.com/cloudflare/mcp) | Broad access | `https://mcp.cloudflare.com/mcp` |',
            '| [**Documentation server**](/apps/docs-ai-search) | Reference | `https://docs.mcp.cloudflare.com/mcp` |',
        ].join('\r\n'));
        expect(servers.map(s => s.name)).toEqual(['Cloudflare API MCP Server', 'Cloudflare Documentation server']);
        expect(servers[1]).toMatchObject({
            websiteUrl: 'https://github.com/cloudflare/mcp-server-cloudflare/tree/main/apps/docs-ai-search',
            remotes: [{ type: 'streamable-http', url: 'https://docs.mcp.cloudflare.com/mcp' }],
        });
    });

    it('reads the Microsoft sections and skips headings that are not servers', () => {
        const servers = parseMicrosoftReadme([
            '# Title', '### 📝 Markitdown', '- **REPOSITORY**: [microsoft/markitdown](https://github.com/microsoft/markitdown/tree/main/x)',
            '- **DESCRIPTION**: Converts files to Markdown.', '- **CATEGORY**: `DEVELOPER TOOLS`', '- **TYPE**: `Local`',
            '### <img src="x" alt="Logo" /> Azure Resource Manager', '- **DESCRIPTION**: Manages resources.', '- **TYPE**: `REMOTE` - `https://mcp.management.azure.com`',
            '### Contributing', 'Text.',
        ].join('\n'));
        expect(servers.map(s => [s.id, s.repository?.url ?? null, s.remotes?.[0].url ?? null])).toEqual([
            ['com.microsoft.mcp/markitdown', 'https://github.com/microsoft/markitdown', null],
            ['com.microsoft.mcp/azure-resource-manager', null, 'https://mcp.management.azure.com'],
        ]);
        expect(servers[0].tags).toContain('developer-tools');
    });

    it('keeps placeholders, and still removes real tags', () => {
        const [server] = parseMicrosoftReadme('### <img src="x" alt="Logo" /> Azure\n- **DESCRIPTION**: Set <GITHUB_TOKEN> for <workspace-id> in <region>.<br> See <b>docs</b>.\n- **TYPE**: `Local`');
        expect(server.name).toBe('Azure');
        expect(server.description).toBe('Set <GITHUB_TOKEN> for <workspace-id> in <region>. See docs.');
    });

    it.each([
        ['Use <owner/repo> or <your token> at <HOST:PORT>.', 'Use <owner/repo> or <your token> at <HOST:PORT>.'],
        ['Set <title> and <data>.', 'Set <title> and <data>.'],
        ['Set <time> in config, see <output>.', 'Set <time> in config, see <output>.'],
        ['Set <API KEY> or <api.key>.', 'Set <API KEY> or <api.key>.'],
        ['See <https://learn.microsoft.com/x>.', 'See https://learn.microsoft.com/x.'],
        ['Run <code>npx x</code><br/> now <!-- not <this> -->here.', 'Run npx x now here.'],
        ['A <a href="https://x.test">link</a> <svg width="1"><path d="M0"/></svg>end.', 'A link end.'],
    ])('reads %s', (markdown, text) => {
        const [server] = parseMicrosoftReadme(`### A\n- **DESCRIPTION**: ${markdown}\n- **TYPE**: \`Local\``);
        expect(server.description).toBe(text);
    });

    it('does not let a placeholder build a tag', () => {
        const [server] = parseMicrosoftReadme('### A\n- **DESCRIPTION**: One <scr<x_y>ipt>two</script> <script>three</script> <img src=x onerror=y> four.\n- **TYPE**: `Local`');
        expect(server.description).not.toMatch(/<\/?(script|img)/i);
    });

    it('leaves no tag behind when tags are nested in each other', () => {
        const [server] = parseMicrosoftReadme('### A <b>B</b>\n- **DESCRIPTION**: One <scr<b>ipt>two</script> [three](https://x.test) for < 5 users.\n- **TYPE**: `Local`');
        expect(server.name).toBe('A B');
        expect(server.description).not.toMatch(/<\/?\w/);
        expect(server.description).toMatch(/^One .*two three for < 5 users\.$/);
    });
});
