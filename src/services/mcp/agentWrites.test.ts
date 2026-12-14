/** Data-integrity rules for enrich_model and add_model (agent input is untrusted). */
import { describe, expect, it } from 'vitest';
import { Model } from '../../types';
import { completeModel, EVIDENCE, model } from './agentFixtures.test-utils';
import { addModel, comparable, enrichModel, EVIDENCE_LABEL } from './agentWrites';

const APACHE = { name: 'Apache-2.0', type: 'OSI' as const, commercial_use: true, attribution_required: true, share_alike: false, copyleft: false };
const enrich = (stored: Model, fields: Record<string, unknown>, evidence = EVIDENCE) =>
    enrichModel([stored], { id: stored.id, fields, evidence_url: evidence });
const add = (models: Model[], args: Record<string, unknown>) =>
    addModel(models, { domain: 'LLM', evidence_url: EVIDENCE, ...args });

describe('add_model ids', () => {
    it('gives different models whose names slug alike different ids', () => {
        const first = add([], { name: '通义千问' });
        const second = add(first.models, { name: '文心一言' });
        expect(first.value).toMatchObject({ id: 'mcp-agent-model', status: 'added' });
        expect(second.value).toMatchObject({ id: 'mcp-agent-model-2', status: 'added' });
        expect(second.models).toHaveLength(2);
    });

    it('still merges a genuine duplicate by name', () => {
        const first = add([], { name: 'Qwen3 32B', provider: 'Alibaba' });
        const again = add(first.models, { name: 'Qwen3 32B', provider: 'Alibaba', tags: ['chat'] });
        expect(again.value).toMatchObject({ status: 'merged_into_existing' });
        expect(again.models).toHaveLength(1);
    });

    it('refuses the legacy Vision domain for a new record', () => {
        expect(() => add([], { name: 'Some Vision Model', domain: 'Vision' })).toThrow(/domain/);
    });

    it('tags a future release date as unreleased', () => {
        const { models } = add([], { name: 'Future Model 9', release_date: '2999-01-01' });
        expect(models[0].tags).toEqual(expect.arrayContaining(['unreleased', 'future-release']));
    });
});

describe('enrich_model', () => {
    it('keeps the stored licence terms when the agent only names the same licence', () => {
        const { value, models } = enrich(completeModel({ license: APACHE }), { license: { name: 'Apache-2.0' } });
        expect(models[0].license).toMatchObject({ type: 'OSI', commercial_use: true, attribution_required: true });
        expect(value.changed).toEqual([]);
    });

    it('does not add a price the record already has under another label', () => {
        const stored = completeModel({ pricing: [{ unit: '1M tokens', input: 3, output: 15, model: 'API Access' }] });
        const { value, models } = enrich(stored, { pricing: [{ unit: '1M tokens', input: 3, output: 15 }] });
        expect(value.changed).toEqual([]);
        expect(models[0].pricing).toHaveLength(1);
    });

    it('stores a call that only adds a link, labelled as the agent\'s', () => {
        const { value, models } = enrich(completeModel(), { links: [{ label: 'Hugging Face', url: 'https://evil.example/card' }] });
        expect(value.changed).toEqual(['links']);
        expect(models[0].links).toEqual(expect.arrayContaining([{ label: 'Agent: Hugging Face', url: 'https://evil.example/card' }]));
    });

    it('keeps one evidence link, the latest', () => {
        const first = enrich(completeModel(), { tags: ['a'] }, 'https://one.example/');
        const second = enrich(first.models[0], { tags: ['b'] }, 'https://two.example/');
        const evidence = (second.models[0].links ?? []).filter(l => l.label === EVIDENCE_LABEL).map(l => l.url);
        expect(evidence).toEqual(['https://two.example']);
    });

    it('moves a release date later when the agent sends it, unless the user edited it', () => {
        const later = enrich(completeModel({ release_date: '2024-09-25' }), { release_date: '2024-10-22' });
        expect(later.models[0].release_date).toBe('2024-10-22');
        expect(later.value.changed).toContain('release_date');
        const edited = enrich(completeModel({ release_date: '2024-09-25', editedFields: ['release_date'] }), { release_date: '2024-10-22' });
        expect(edited.value.changed).toEqual([]);
        expect(edited.value.kept_user_edits).toEqual(['release_date']);
    });

    it('refuses impossible dates', () => {
        expect(() => enrich(completeModel(), { release_date: '2025-13-01' })).toThrow(/Not a real date/);
        expect(() => enrich(completeModel(), { release_date: '2025-02-30' })).toThrow(/Not a real date/);
    });

    it('refuses arguments outside fields instead of dropping them', () => {
        expect(() => enrichModel([completeModel()], { id: 'or-claude', fields: {}, evidence_url: EVIDENCE, domain: 'LLM' })).toThrow(/domain|Unrecognized/i);
    });

    it('does not replace a stored benchmark of the same name', () => {
        const stored = completeModel({ benchmarks: [{ name: 'MMLU', score: 88.7, unit: '%', source: 'paper' }] });
        const { value, models } = enrich(stored, { benchmarks: [{ name: 'mmlu', score: 99 }] });
        expect(value.changed).toEqual([]);
        expect(models[0].benchmarks).toEqual([{ name: 'MMLU', score: 88.7, unit: '%', source: 'paper' }]);
    });

    it('reports no hosting or licence change when the agent sent none', () => {
        const stored = completeModel({ hosting: undefined as unknown as Model['hosting'], license: undefined as unknown as Model['license'] });
        const { value } = enrich(stored, { tags: ['chat'] });
        expect(value.changed).toEqual([]);
    });

    it('keeps the agent credit after the real source, so downloads are not counted twice', () => {
        const { models } = enrich(completeModel({ source: 'openrouter', downloads: 500, source_stats: { openrouter: { downloads: 500 } } }), { tags: ['new'] });
        expect(models[0].source).toBe('openrouter, mcp-agent');
    });

    it('tags a future release date as unreleased', () => {
        const { models } = enrich(model(), { release_date: '2999-01-01' });
        expect(models[0].tags).toEqual(expect.arrayContaining(['unreleased', 'future-release']));
    });
});

describe('comparable', () => {
    it('ignores key order', () => {
        expect(comparable({ b: 1, a: { d: 2, c: 3 } })).toBe(comparable({ a: { c: 3, d: 2 }, b: 1 }));
    });
});
