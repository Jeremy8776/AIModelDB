import { describe, expect, it } from 'vitest';
import { runAgentTool } from './agentTools';
import { AGENT_SOURCE } from './agentWrites';
import { EVIDENCE, server, skill } from './agentFixtures.test-utils';

const data = (servers = [server()], skills = [skill()]) => ({ models: [], servers, skills });
const REPO = 'https://github.com/acme/fs';

describe('enrich_mcp_server', () => {
    it('fills blanks, credits the agent and keeps the evidence in _meta', () => {
        const result = runAgentTool('enrich_mcp_server', {
            id: 'io.github.acme/fs', evidence_url: REPO,
            fields: { description: 'Read and write files.', version: '1.2.0', tags: ['files'], license: { name: 'MIT', type: 'OSI', commercial_use: true } },
        }, data());
        const after = result.nextServers![0];
        expect(after.description).toBe('Read and write files.');
        expect(after.version).toBe('1.2.0');
        expect(after.tags).toContain('files');
        expect(after.license?.name).toBe('MIT');
        expect(after.source).toContain(AGENT_SOURCE);
        expect((after._meta?.[AGENT_SOURCE] as { evidence: string[] }).evidence).toEqual([REPO]);
        expect((result.value as { changed: string[] }).changed).toEqual(expect.arrayContaining(['description', 'version', 'tags', 'license']));
        expect(result.nextModels).toBeUndefined();
    });

    it('keeps fields the user edited by hand and reports them', () => {
        const before = [server({ description: 'Mine', editedFields: ['description'] })];
        const result = runAgentTool('enrich_mcp_server', { id: 'io.github.acme/fs', evidence_url: REPO, fields: { description: 'Theirs' } }, data(before));
        expect(result.nextServers).toBeUndefined();
        expect(result.value).toMatchObject({ changed: [], kept_user_edits: ['description'] });
    });

    it('maps website_url to the record field and reports the edit name', () => {
        const before = [server({ websiteUrl: 'https://acme.dev', editedFields: ['websiteUrl'] })];
        const result = runAgentTool('enrich_mcp_server', { id: 'io.github.acme/fs', evidence_url: REPO, fields: { website_url: 'https://other.dev' } }, data(before));
        expect(result.value).toMatchObject({ kept_user_edits: ['website_url'] });
    });

    it('caps the evidence trail at the last 10 links', () => {
        let servers = [server()];
        for (let i = 0; i < 12; i++) {
            const r = runAgentTool('enrich_mcp_server', { id: 'io.github.acme/fs', evidence_url: `https://example.com/${i}`, fields: { tags: [`t${i}`] } }, data(servers));
            servers = r.nextServers ?? servers;
        }
        const evidence = (servers[0]._meta?.[AGENT_SOURCE] as { evidence: string[] }).evidence;
        expect(evidence).toHaveLength(10);
        expect(evidence[9]).toBe('https://example.com/11');
    });

    it('needs an evidence URL and refuses unknown fields and ids', () => {
        expect(() => runAgentTool('enrich_mcp_server', { id: 'io.github.acme/fs', fields: { version: '1' } }, data())).toThrow(/evidence_url/);
        expect(() => runAgentTool('enrich_mcp_server', { id: 'io.github.acme/fs', evidence_url: REPO, fields: { downloads: 9 } }, data())).toThrow(/Invalid arguments/);
        expect(() => runAgentTool('enrich_mcp_server', { id: 'nope', evidence_url: REPO, fields: { version: '1' } }, data())).toThrow(/search_mcp_servers/);
    });
});

describe('add_mcp_server', () => {
    it('adds a new server credited to the agent', () => {
        const result = runAgentTool('add_mcp_server', { name: 'Weather MCP', description: 'Forecasts.', repository_url: 'https://github.com/x/weather', evidence_url: 'https://github.com/x/weather' }, data());
        expect(result.value).toEqual({ id: 'mcp-agent/weather-mcp', status: 'added' });
        const added = result.nextServers!.find(s => s.id === 'mcp-agent/weather-mcp')!;
        expect(added.source).toBe(AGENT_SOURCE);
        expect(added.repository?.url).toBe('https://github.com/x/weather');
    });

    it('merges into the server with the same repository', () => {
        const result = runAgentTool('add_mcp_server', { name: 'acme fs', description: 'Files.', repository_url: REPO, evidence_url: REPO }, data());
        expect(result.value).toEqual({ id: 'io.github.acme/fs', status: 'merged_into_existing' });
        expect(result.nextServers).toHaveLength(1);
        expect(result.nextServers![0].description).toBe('Files.');
    });

    it('does not merge a different server that shares a monorepo URL', () => {
        const MONO = 'https://github.com/modelcontextprotocol/servers';
        const everything = server({ id: 'io.npm.x/server-everything', name: 'server-everything', source: 'npm, awesome-mcp', repository: { url: MONO, source: 'github' } });
        expect(() => runAgentTool('add_mcp_server', { name: 'Filesystem', description: 'Files.', repository_url: MONO, evidence_url: MONO }, data([everything])))
            .toThrow(/server-everything.*enrich_mcp_server.*website_url/);
        const same = runAgentTool('add_mcp_server', { name: 'Everything', description: 'Test server.', repository_url: MONO, evidence_url: MONO }, data([everything]));
        expect(same.value).toEqual({ id: 'io.npm.x/server-everything', status: 'merged_into_existing' });
        const apart = runAgentTool('add_mcp_server', { name: 'Filesystem', description: 'Files.', website_url: `${MONO}/tree/main/src/filesystem`, evidence_url: MONO }, data([everything]));
        expect((apart.value as { status: string }).status).toBe('added');
    });

    it('needs a description', () => {
        expect(() => runAgentTool('add_mcp_server', { name: 'X', evidence_url: REPO }, data())).toThrow(/description/);
    });
});

describe('enrich_skill', () => {
    it('adds triggers and runtimes and keeps hand edits', () => {
        const before = [skill({ family: 'mine', editedFields: ['family'] })];
        const result = runAgentTool('enrich_skill', {
            id: 'anthropic/skills/pdf', evidence_url: EVIDENCE,
            fields: { family: 'theirs', triggers: ['fill this PDF'], runtimes: ['claude-code'], install_command: '/plugin install pdf' },
        }, data([], before));
        const after = result.nextSkills![0];
        expect(after.family).toBe('mine');
        expect(after.triggers).toEqual(['fill this PDF']);
        expect(after.requires?.runtimes).toEqual(['claude-code']);
        expect(after.install_command).toBe('/plugin install pdf');
        expect(result.value).toMatchObject({ kept_user_edits: ['family'] });
        expect((result.value as { changed: string[] }).changed).toEqual(expect.arrayContaining(['triggers', 'requires', 'install_command']));
    });

    it('rejects an unknown runtime', () => {
        expect(() => runAgentTool('enrich_skill', { id: 'anthropic/skills/pdf', evidence_url: EVIDENCE, fields: { runtimes: ['emacs'] } }, data())).toThrow(/Invalid arguments/);
    });
});
