/** Sorting and searching the model table: filterLogic, modelQuery and searchMatch together. */
import { describe, expect, it } from 'vitest';
import { model } from '../services/mcp/agentFixtures.test-utils';
import type { Model, Pricing } from '../types';
import { filterModels, FilterOptions } from './filterLogic';
import { parseParameterCount } from './modelNumbers';
import { searchRecords } from './searchMatch';
import { sortMcpServers } from './mcpListLogic';

const base: FilterOptions = { query: '', domainPick: 'All', sortKey: 'name', minDownloads: 0, pageSize: null };
const ids = (models: Model[], options: Partial<FilterOptions>) => filterModels(models, { ...base, ...options }).map(m => m.id);
const price = (input: number): Pricing[] => [{ input, output: input, unit: '1M tokens', currency: 'USD' } as Pricing];

describe('sorting', () => {
    it('sorts by price, with models that have none last in both directions', () => {
        const list = [model({ id: 'none', pricing: [] }), model({ id: 'dear', pricing: price(10) }), model({ id: 'cheap', pricing: price(0.1) }), model({ id: 'plan', pricing: [{ flat: 1, unit: 'month' } as Pricing] })];
        expect(ids(list, { sortKey: 'pricing', sortDirection: 'asc' })).toEqual(['cheap', 'dear', 'none', 'plan']);
        expect(ids(list, { sortKey: 'pricing', sortDirection: 'desc' })).toEqual(['dear', 'cheap', 'none', 'plan']);
    });

    it('puts missing and invalid dates last, in a stable order', () => {
        const list = [model({ id: 'x', release_date: 'Unknown' }), model({ id: 'old', release_date: '2024-01-01' }), model({ id: 'y', release_date: null }), model({ id: 'new', release_date: '2026-01-01' })];
        expect(ids(list, { sortKey: 'release_date', sortDirection: 'desc' })).toEqual(['new', 'old', 'x', 'y']);
        expect(ids(list, { sortKey: 'release_date', sortDirection: 'asc' })).toEqual(['old', 'new', 'x', 'y']);
    });

    it('reads model sizes', () => {
        expect(parseParameterCount('8x7B')).toBe(56e9);
        expect(parseParameterCount('1.5T')).toBe(1.5e12);
        expect(parseParameterCount('Up to 70 billion')).toBe(70e9);
        expect(parseParameterCount('137,000,000')).toBe(137e6);
        expect(parseParameterCount('Unknown')).toBeNull();
        const list = ['7B', '8x7B', null, '1.5T', '350M'].map(size => model({ id: String(size), parameters: size as string }));
        expect(ids(list, { sortKey: 'parameters', sortDirection: 'desc' })).toEqual(['1.5T', '8x7B', '7B', '350M', 'null']);
    });

    it('sorts servers without a release date last', () => {
        const at = (id: string, publishedAt?: string) => ({ id, name: id, publishedAt }) as never;
        const sorted = (dir: 'asc' | 'desc') => sortMcpServers([at('none'), at('old', '2024-01-01'), at('bad', 'soon'), at('new', '2026-01-01')], 'updatedAt', dir).map(s => s.id);
        expect(sorted('desc').slice(0, 2)).toEqual(['new', 'old']);
        expect(sorted('asc').slice(0, 2)).toEqual(['old', 'new']);
    });
});

describe('search', () => {
    const list = [
        model({ id: '1', name: 'Alpha', provider: 'Acme', source: 'HuggingFace', description: 'fast vision model', tags: ['chat'], isFavorite: true, downloads: 5000 }),
        model({ id: '2', name: 'Beta', provider: 'Zed', source: 'OpenRouter', description: 'code', tags: ['code'], downloads: 5 }),
    ];

    it.each(['alpha', 'fast vision', 'vision fast', 'provider:acme', 'source:openrouter', 'tag:chat', '-tag:chat', 'is:favorite', 'downloads:>100', 'zed', '  beta  ', 'nothing'])(
        'the tab count for "%s" equals the rows shown', query => {
            expect(searchRecords('models', list, query).length).toBe(ids(list, { query }).length);
        });

    it('lets the user\'s NSFW decision beat the flag and the tags', () => {
        const flagged = [model({ id: 'safe', nsfwOverride: 'safe', tags: ['mature'] }), model({ id: 'hidden', nsfwOverride: 'flagged' }), model({ id: 'tagged', tags: ['nsfw'] })];
        expect(ids(flagged, { hideNSFW: true })).toEqual(['safe']);
    });
});
