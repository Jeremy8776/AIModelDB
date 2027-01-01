import { describe, expect, it } from 'vitest';
import { model, server, skill } from '../services/mcp/agentFixtures.test-utils';
import { searchRecords } from './searchMatch';
import { buildSearchSuggestions } from './searchSuggestions';

const models = [
    model({ id: 'm1', name: 'Llama 3 70B', provider: 'Meta', source: 'HuggingFace, OpenRouter' }),
    model({ id: 'm2', name: 'Llama 3 8B', provider: 'Meta' }),
    model({ id: 'm3', name: 'Claude', provider: 'Anthropic' }),
    model({ id: 'm4', name: 'Flux', provider: 'Black Forest Labs' }),
];
const mcp = [server({ name: 'Filesystem' })];
const skills = [skill({ name: 'Code Review' })];

function suggest(query: string, cursor = query.length) {
    return buildSearchSuggestions({
        query, cursor, models, mcp, skills,
        matches: { models: searchRecords('models', models, query), mcp: searchRecords('mcp', mcp, query), skills: searchRecords('skills', skills, query) },
    });
}

describe('buildSearchSuggestions', () => {
    it('shows the filters before the user types', () => {
        expect(suggest('').map(s => s.kind === 'hint' && s.query)).toEqual(expect.arrayContaining(['provider:', 'source:']));
    });

    it('offers records from every tab, which open by id', () => {
        expect(suggest('llama')[0]).toMatchObject({ kind: 'result', entity: 'models', label: 'Llama 3 70B', id: 'm1' });
        expect(suggest('code review')[0]).toMatchObject({ kind: 'result', entity: 'skills', label: 'Code Review' });
    });

    it('offers the values of a filter, the most used first, in quotes when they hold a space', () => {
        expect(suggest('provider:').map(s => s.label)).toEqual(['Meta', 'Anthropic', 'Black Forest Labs']);
        expect(suggest('provider:black')[0]).toMatchObject({ query: 'provider:"Black Forest Labs" ' });
        expect(suggest('source:').map(s => s.label)).toEqual(expect.arrayContaining(['HuggingFace', 'OpenRouter']));
    });

    it('completes the word at the cursor and keeps the rest of the query', () => {
        expect(suggest('llama provider:me is:open', 17)[0]).toMatchObject({ query: 'llama provider:Meta is:open', cursor: 20 });
        expect(suggest('llama -lic').find(s => s.kind === 'hint')).toBeUndefined();
        expect(suggest('llama lic').find(s => s.kind === 'hint')).toMatchObject({ query: 'llama license:', cursor: 14 });
    });

    it('uses the values of the current lists', () => {
        expect(suggest('provider:').length).toBe(3);
        const fewer = [model({ provider: 'Mistral' })];
        const result = buildSearchSuggestions({ query: 'provider:', cursor: 9, models: fewer, mcp: [], skills: [], matches: { models: fewer, mcp: [], skills: [] } });
        expect(result.map(s => s.label)).toEqual(['Mistral']);
    });
});
