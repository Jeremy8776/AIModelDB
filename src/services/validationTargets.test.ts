import { expect, it } from 'vitest';
import type { Model } from '../types';
import { TargetFilter, selectTargets } from './validationTargets';

const model = (id: string, over: Partial<Model> = {}): Model => ({
    id, name: id, domain: 'LLM', source: 't', provider: 'Acme', description: 'd', parameters: '7B', context_window: '8K', tags: ['chat'], release_date: '2025-01-01',
    license: { name: 'MIT', type: 'OSI', commercial_use: true, attribution_required: true, share_alike: false, copyleft: false },
    hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
    ...over,
});
const list = [
    model('complete'),
    model('noDate', { release_date: null }),
    model('bare', { provider: null, description: null, parameters: null }),
    model('noSize', { parameters: null, downloads: 9, release_date: '2026-01-01' }),
];
const ids = (filter: Partial<TargetFilter>) =>
    selectTargets(list, { provider: 'all', missing: [], order: 'incomplete', limit: null, ...filter }).targets.map(m => m.id);

it('selects incomplete records by maker, missing field, order and limit', () => {
    expect(ids({})).toEqual(['bare', 'noDate', 'noSize']);
    expect(ids({ provider: 'Unknown' })).toEqual(['bare']);
    expect(ids({ missing: ['parameters'] })).toEqual(['bare', 'noSize']);
    expect(ids({ order: 'recent' })[0]).toBe('noSize');
    expect(ids({ order: 'popular' })[0]).toBe('noSize');
    expect(ids({ limit: 1 })).toEqual(['bare']);
    expect(selectTargets(list, { provider: 'all', missing: [], order: 'incomplete', limit: 1 }).matches).toBe(3);
});
