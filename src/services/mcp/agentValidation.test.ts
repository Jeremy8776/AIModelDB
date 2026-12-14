import { describe, expect, it } from 'vitest';
import { runAgentTool } from './agentTools';
import { getValidationQueue, ValidationEntry, validationKey } from './agentValidation';
import { completeModel, EVIDENCE, model, server, skill } from './agentFixtures.test-utils';

const NOW = Date.parse('2026-12-14T12:00:00Z');
const entry = (over: Partial<ValidationEntry>): ValidationEntry => ({
    key: validationKey('model', 'or-claude'), kind: 'model', id: 'or-claude', name: 'Claude Sonnet',
    verdict: 'confirmed', at: '2026-12-01T00:00:00Z', evidence_url: EVIDENCE, ...over,
});
const queue = (models = [model(), completeModel()], validations: ValidationEntry[] = [], args: object = {}) =>
    getValidationQueue({ models, servers: [server()], skills: [skill()], validations: new Map(validations.map(v => [v.key, v])) }, args, NOW);

describe('get_validation_queue', () => {
    it('ranks an inconsistent licence above plain gaps and says what to check', () => {
        const odd = completeModel({ id: 'odd', name: 'Odd', license: { name: 'Apache-2.0', type: 'OSI', commercial_use: false, attribution_required: false, share_alike: false, copyleft: false } });
        const result = queue([model(), odd]);
        expect(result.items[0].id).toBe('odd');
        expect(result.items[0].reasons).toContain('conflict');
        expect(result.items[0].checks[0]).toMatch(/OSI but marked no commercial use/);
        expect(result.items[0].url).toBe('https://www.anthropic.com/claude');
        expect(result.items[1].reasons).toEqual(['gaps', 'never_validated']);
    });

    it('leaves out a complete record validated recently, and brings it back once stale', () => {
        expect(queue(undefined, [entry({})]).items.map(i => i.id)).toEqual(['hf-llama']);
        const stale = queue(undefined, [entry({ at: '2025-01-01T00:00:00Z' })]);
        expect(stale.items.find(i => i.id === 'or-claude')?.reasons).toEqual(['stale']);
    });

    it('keeps an unresolved agent flag in the queue', () => {
        const result = queue(undefined, [entry({ verdict: 'flagged', resolved: false })], { reason: 'flagged' });
        expect(result.items.map(i => i.id)).toEqual(['or-claude']);
    });

    it('flags a release date in the future', () => {
        const result = queue([completeModel({ release_date: '2031-01-01' })]);
        expect(result.items[0].checks.join(' ')).toMatch(/in the future/);
    });

    it('covers MCP servers and skills, and checks its arguments', () => {
        expect(queue(undefined, [], { kind: 'mcp_server' }).items[0]).toMatchObject({ kind: 'mcp_server', id: 'io.github.acme/fs', url: 'https://github.com/acme/fs' });
        expect(queue(undefined, [], { kind: 'skill' }).items[0].kind).toBe('skill');
        expect(() => queue(undefined, [], { kind: 'robot' })).toThrow(/Invalid arguments/);
        expect(() => queue(undefined, [], { limit: 1000 })).toThrow(/Invalid arguments/);
    });
});

describe('submit_validation', () => {
    const data = () => ({ models: [model()], servers: [server()], skills: [skill()] });

    it('records a confirmation with no data change', () => {
        const result = runAgentTool('submit_validation', { kind: 'model', id: 'hf-llama', verdict: 'confirmed', evidence_url: EVIDENCE }, data(), { client: 'Claude Code' });
        expect(result.nextModels).toBeUndefined();
        expect(result.validation).toMatchObject({ key: 'model:hf-llama', verdict: 'confirmed', client: 'Claude Code', evidence_url: EVIDENCE });
        expect(result.value).toMatchObject({ verdict: 'confirmed', changed: [] });
    });

    it('applies corrections through the enrich path for the right list', () => {
        const result = runAgentTool('submit_validation', {
            kind: 'mcp_server', id: 'io.github.acme/fs', verdict: 'corrected', evidence_url: 'https://github.com/acme/fs',
            corrections: { license: { name: 'MIT', type: 'OSI', commercial_use: true } },
        }, data());
        expect(result.nextServers![0].license?.name).toBe('MIT');
        expect(result.nextModels).toBeUndefined();
        expect(result.value).toMatchObject({ verdict: 'corrected', changed: ['license'] });
        expect(result.validation?.verdict).toBe('corrected');
    });

    it('raises a flag with the agent\'s reason', () => {
        const result = runAgentTool('submit_validation', { kind: 'model', id: 'hf-llama', verdict: 'flagged', notes: 'Licence page says research only.', evidence_url: EVIDENCE }, data());
        expect(result.flag).toEqual({ kind: 'model', id: 'hf-llama', name: 'Llama 3 8B', reason: 'Licence page says research only.', evidence_url: EVIDENCE });
        expect(result.validation).toMatchObject({ verdict: 'flagged', resolved: false });
    });

    it('needs corrections for corrected, notes for flagged, and a real record', () => {
        expect(() => runAgentTool('submit_validation', { kind: 'model', id: 'hf-llama', verdict: 'corrected', evidence_url: EVIDENCE }, data())).toThrow(/corrections/);
        expect(() => runAgentTool('submit_validation', { kind: 'model', id: 'hf-llama', verdict: 'flagged', evidence_url: EVIDENCE }, data())).toThrow(/notes/);
        expect(() => runAgentTool('submit_validation', { kind: 'skill', id: 'nope', verdict: 'confirmed', evidence_url: EVIDENCE }, data())).toThrow(/search_skills/);
        expect(() => runAgentTool('submit_validation', { kind: 'model', id: 'hf-llama', verdict: 'confirmed' }, data())).toThrow(/evidence_url/);
    });

    it('shows the last validation on reads', () => {
        const validations = new Map([['model:hf-llama', entry({ key: 'model:hf-llama', id: 'hf-llama' })]]);
        const result = runAgentTool('get_model', { id: 'hf-llama' }, { ...data(), validations });
        expect(result.value).toMatchObject({ last_validated: { at: '2026-12-01T00:00:00Z', verdict: 'confirmed' } });
    });
});
