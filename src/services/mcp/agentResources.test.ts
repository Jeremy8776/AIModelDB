import { describe, expect, it } from 'vitest';
import { runAgentTool } from './agentTools';
import { parseResourceUri, RESOURCE_PAGE, resourceUri } from './agentResources';
import { model, server, skill } from './agentFixtures.test-utils';

describe('record resources', () => {
    it('round-trips ids with slashes', () => {
        const uri = resourceUri('mcp_server', 'io.github.acme/fs');
        expect(uri).toBe('aimodeldb://mcp-server/io.github.acme%2Ffs');
        expect(parseResourceUri(uri)).toEqual({ kind: 'mcp_server', id: 'io.github.acme/fs' });
        expect(parseResourceUri('aimodeldb://robot/x')).toBeNull();
        expect(parseResourceUri('aimodeldb://model/%E0%A4%A')).toBeNull();
    });

    it('pages through every record with a cursor', () => {
        const models = Array.from({ length: RESOURCE_PAGE + 5 }, (_, i) => model({ id: `m${i}`, name: `M${i}` }));
        const data = { models, servers: [server()], skills: [skill()] };
        const first = runAgentTool('_resources_list', {}, data).value as { resources: { uri: string }[]; nextCursor?: string };
        expect(first.resources).toHaveLength(RESOURCE_PAGE);
        expect(first.nextCursor).toBe(String(RESOURCE_PAGE));
        const second = runAgentTool('_resources_list', { cursor: first.nextCursor }, data).value as { resources: { uri: string }[]; nextCursor?: string };
        expect(second.resources.map(r => r.uri).slice(-2)).toEqual([resourceUri('mcp_server', 'io.github.acme/fs'), resourceUri('skill', 'anthropic/skills/pdf')]);
        expect(second.nextCursor).toBeUndefined();
    });

    it('reads a record as JSON with its gaps, and refuses unknown URIs', () => {
        const data = { models: [model()], servers: [], skills: [] };
        const read = runAgentTool('_resource_read', { uri: resourceUri('model', 'hf-llama') }, data).value as { contents: { text: string; mimeType: string }[] };
        expect(read.contents[0].mimeType).toBe('application/json');
        expect(JSON.parse(read.contents[0].text)).toMatchObject({ id: 'hf-llama', missing: expect.arrayContaining(['license']), last_validated: null });
        expect(() => runAgentTool('_resource_read', { uri: resourceUri('model', 'nope') }, data)).toThrow(/^Resource not found/);
        expect(() => runAgentTool('_resource_read', { uri: 'file:///etc/passwd' }, data)).toThrow(/^Resource not found/);
    });
});
