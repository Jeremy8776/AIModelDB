import { describe, expect, it } from 'vitest';
import { Model } from '../../types';
import { runAgentTool } from './agentTools';
import { missingModelFields } from '../../utils/missingFields';
import { AGENT_SOURCE } from './agentWrites';

const model = (over: Partial<Model>): Model => ({
    id: 'hf-llama',
    name: 'Llama 3 8B',
    provider: 'Meta',
    domain: 'LLM',
    source: 'huggingface',
    license: { name: 'Unknown', type: 'Custom', commercial_use: false, attribution_required: false, share_alike: false, copyleft: false },
    hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
    tags: [],
    downloads: 1000,
    ...over,
});

const data = (models: Model[]) => ({ models, servers: [], skills: [] });
const EVIDENCE = 'https://huggingface.co/meta-llama/Meta-Llama-3-8B';

describe('read tools', () => {
    const models = [
        model({}),
        model({ id: 'or-claude', name: 'Claude Sonnet', provider: 'Anthropic', source: 'openrouter, anthropic', downloads: 5, description: 'x', tags: ['chat'], parameters: '?', context_window: '200K', release_date: '2025-01-01', license: { name: 'Proprietary', type: 'Proprietary', commercial_use: true, attribution_required: false, share_alike: false, copyleft: false } }),
    ];

    it('searches with filters and caps the page size', () => {
        const { value } = runAgentTool('search_models', { source: 'anthropic', limit: 9999 }, data(models)) as { value: any };
        expect(value.total).toBe(1);
        expect(value.limit).toBe(200);
        expect(value.items[0].id).toBe('or-claude');
    });

    it('lists the missing fields of incomplete models', () => {
        const { value } = runAgentTool('find_incomplete_models', { field: 'license' }, data(models)) as { value: any };
        expect(value.items.map((r: any) => r.id)).toEqual(['hf-llama']);
        expect(value.items[0].missing).toEqual(expect.arrayContaining(['license', 'parameters', 'context_window', 'tags']));
    });

    it('explains a missing id', () => {
        expect(() => runAgentTool('get_model', { id: 'nope' }, data(models))).toThrow(/search_models/);
    });

    it('counts gaps in db_stats', () => {
        const { value } = runAgentTool('db_stats', {}, data(models)) as { value: any };
        expect(value.models).toBe(2);
        expect(value.models_with_gaps).toBe(1);
    });

    it('treats a model with every key field as complete', () => {
        expect(missingModelFields(models[1])).toEqual([]);
    });
});

describe('enrich_model', () => {
    it('fills blanks, adds tags, credits the agent and records the evidence', () => {
        const before = [model({})];
        const result = runAgentTool('enrich_model', {
            id: 'hf-llama',
            evidence_url: EVIDENCE,
            fields: { parameters: '8B', context_window: '8K', tags: ['llama'], license: { name: 'Llama 3 Community', type: 'Custom', commercial_use: true } },
        }, data(before));
        const after = result.nextModels![0];
        expect(after.parameters).toBe('8B');
        expect(after.context_window).toBe('8K');
        expect(after.tags).toContain('llama');
        expect(after.license.name).toBe('Llama 3 Community');
        expect(after.source).toContain(AGENT_SOURCE);
        expect(after.links?.some(l => l.url === EVIDENCE)).toBe(true);
        expect((result.value as any).changed).toEqual(expect.arrayContaining(['parameters', 'context_window', 'tags', 'license']));
        expect(before[0].parameters).toBeUndefined(); // input list not mutated
    });

    it('never overwrites a field the user edited by hand', () => {
        const before = [model({ parameters: '8.03B', editedFields: ['parameters'] })];
        const result = runAgentTool('enrich_model', { id: 'hf-llama', evidence_url: EVIDENCE, fields: { parameters: '8B' } }, data(before));
        expect(result.nextModels).toBeUndefined();
        expect((result.value as any).kept_user_edits).toEqual(['parameters']);
    });

    it('fills a blank provider, which merge otherwise treats as identity', () => {
        const result = runAgentTool('enrich_model', { id: 'hf-llama', evidence_url: EVIDENCE, fields: { provider: 'Meta AI' } }, data([model({ provider: null })]));
        expect(result.nextModels![0].provider).toBe('Meta AI');
    });

    it('does not let hosting flags be switched off', () => {
        const result = runAgentTool('enrich_model', { id: 'hf-llama', evidence_url: EVIDENCE, fields: { hosting: { weights_available: false, api_available: true } } }, data([model({})]));
        expect(result.nextModels![0].hosting).toMatchObject({ weights_available: true, api_available: true });
    });

    it('rejects bad input with a readable message', () => {
        expect(() => runAgentTool('enrich_model', { id: 'hf-llama', evidence_url: 'javascript:alert(1)', fields: {} }, data([model({})]))).toThrow(/evidence_url/);
        expect(() => runAgentTool('enrich_model', { id: 'hf-llama', evidence_url: EVIDENCE, fields: { downloads: 5 } }, data([model({})]))).toThrow(/Invalid arguments/);
        expect(() => runAgentTool('enrich_model', { id: 'hf-llama', evidence_url: EVIDENCE, fields: { release_date: 'May 2024' } }, data([model({})]))).toThrow(/YYYY-MM-DD/);
    });
});

describe('add_model', () => {
    it('adds a new model with safe defaults', () => {
        const result = runAgentTool('add_model', { name: 'Qwen3 32B', provider: 'Alibaba', domain: 'LLM', evidence_url: 'https://qwenlm.github.io/' }, data([model({})]));
        expect((result.value as any).status).toBe('added');
        const added = result.nextModels!.find(m => m.name === 'Qwen3 32B')!;
        expect(added.source).toBe(AGENT_SOURCE);
        expect(added.hosting.weights_available).toBe(false);
        expect(added.license.commercial_use).toBe(false);
    });

    it('merges into an existing model instead of duplicating it', () => {
        const result = runAgentTool('add_model', { name: 'Llama 3 8B', provider: 'Meta', domain: 'LLM', parameters: '8B', evidence_url: EVIDENCE }, data([model({})]));
        expect((result.value as any)).toEqual({ id: 'hf-llama', status: 'merged_into_existing' });
        expect(result.nextModels).toHaveLength(1);
        expect(result.nextModels![0].parameters).toBe('8B');
    });
});
