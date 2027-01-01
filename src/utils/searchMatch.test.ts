import { describe, expect, it } from 'vitest';
import { model as baseModel, server as baseServer, skill as baseSkill } from '../services/mcp/agentFixtures.test-utils';
import type { MCPServer, Model, Skill } from '../types';
import { bestMatches, compileSearch, matchesMCP, matchesModel, matchesSkill, searchRecords, sortByMatch } from './searchMatch';

const model = (over: Partial<Model> = {}): Model => baseModel({
    name: 'Llama 3', description: 'Open weights LLM', tags: ['open-source'],
    license: { name: 'MIT', type: 'OSI', commercial_use: true, attribution_required: false, share_alike: false, copyleft: false },
    ...over,
});
const mcp = (over: Partial<MCPServer> = {}): MCPServer => baseServer({
    id: 'io.github.acme/server', name: 'Filesystem', description: 'Read files from disk', ...over,
});
const skill = (over: Partial<Skill> = {}): Skill => baseSkill({
    id: 's', name: 'Algorithmic Art', description: 'p5.js art', tags: ['art', 'creative'], ...over,
});

const names = (records: { name: string }[]) => records.map(r => r.name);

describe('words', () => {
    it('match in any order and in any field', () => {
        const s = mcp({ name: 'pg-tools', description: 'Talk to your Postgres database' });
        expect(matchesMCP(s, 'postgres database')).toBe(true);
        expect(matchesMCP(s, 'database postgres')).toBe(true);
        expect(matchesMCP(s, 'acme database')).toBe(true);
        expect(matchesMCP(s, 'mysql database')).toBe(false);
        expect(matchesMCP(s, '"database postgres"')).toBe(false);
        expect(matchesModel(model(), 'meta weights open-source')).toBe(true);
        expect(matchesSkill(skill(), 'creative p5')).toBe(true);
    });

    it('do not need the spaces and hyphens of a name', () => {
        const gpt = model({ name: 'OpenAI: GPT-5 Mini', description: null });
        for (const query of ['gpt5', 'gpt-5', 'gpt 5 mini']) expect(matchesModel(gpt, query), query).toBe(true);
        expect(matchesModel(gpt, 'gpt6')).toBe(false);
    });

    it('leave out small words and the word for the tab, when something else is left', () => {
        const s = mcp({ name: 'Slack', description: 'Send a message' });
        expect(matchesMCP(s, 'is there an mcp server for slack messages')).toBe(true);
        expect(matchesMCP(s, 'server')).toBe(true); // it is in the id
        expect(matchesMCP(mcp({ id: 'x/y', name: 'Slack', description: '' }), 'server')).toBe(false);
    });

    it('do not find every server on GitHub with "github"', () => {
        expect(matchesMCP(mcp(), 'github')).toBe(false);
        expect(matchesMCP(mcp({ id: 'io.github.acme/github-issues' }), 'github')).toBe(true);
    });

    it('with a colon still find a name such as "qwen:7b"', () => {
        expect(matchesModel(model({ name: 'qwen:7b' }), 'qwen:7b')).toBe(true);
        expect(compileSearch('models', 'qwen:7b').issues).toEqual([{ kind: 'unknown', text: 'qwen:7b', operator: 'qwen' }]);
    });
});

describe('filters', () => {
    it.each<[string, Partial<Model>, boolean]>([
        ['downloads:>1m', { downloads: 2_000_000 }, true],
        ['downloads:>1m', { downloads: 900_000 }, false],
        ['downloads:>1m', { downloads: null }, false],
        ['licence:mit', {}, true],
        ['-license:mit', {}, false],
        ['provider:"meta ai"', { provider: 'Meta AI' }, true],
        ['context:>=128k', { context_window: '131072' }, true],
        ['context:128k', { context_window: '32K' }, false],
        ['size:<=8b', { parameters: '7B' }, true],
        ['size:8b', { parameters: '8x7B' }, false],
        ['price:<1', { pricing: [{ unit: '1M tokens', input: 0.5, output: 1, currency: 'USD' }] }, true],
        ['price:<1', { pricing: [{ unit: '1M tokens', input: 3, output: 15, currency: 'USD' }] }, false],
        ['has:tools', { tags: ['function-calling'] }, true],
        ['has:tools', {}, false],
        ['tag:tools', { tags: ['tool-use'] }, true],
        ['is:open', {}, true],
        ['is:favourite', { isFavorite: true }, true],
        ['is:retiring', { retirements: [{ host: 'OpenRouter', date: '2027-03-01' }] }, true],
        ['is:retiring', { retirements: [{ host: 'OpenRouter', date: null }] }, false],
    ])('%s with %j is %s', (query, over, expected) => {
        expect(matchesModel(model(over), query)).toBe(expected);
    });

    it('tell a model that fails from a model that does not say', () => {
        const { matches, unknown } = compileSearch('models', 'context:>100k');
        const silent = model({ context_window: null });
        expect([matches(silent), unknown(silent)]).toEqual([false, true]);
        const small = model({ context_window: '8K' });
        expect([matches(small), unknown(small)]).toEqual([false, false]);
        // A word that does not match rules the model out, whatever its context is.
        expect(compileSearch('models', 'context:>100k qwen').unknown(silent)).toBe(false);
        // "Not above 100K" cannot be said of it either.
        expect(compileSearch('models', '-context:>100k').matches(silent)).toBe(false);
    });

    it('for models find nothing on the other tabs', () => {
        for (const query of ['domain:LLM', '-domain:LLM', 'context:>1k', 'has:tools', 'is:open']) {
            expect(matchesMCP(mcp(), query), query).toBe(false);
            expect(matchesSkill(skill(), query), query).toBe(false);
        }
        expect(matchesMCP(mcp({ downloads: 50 }), 'downloads:>10')).toBe(true);
        expect(matchesSkill(skill(), 'tag:art')).toBe(true);
    });

    it('that cannot be read are reported, and one that is still being typed is not', () => {
        expect(compileSearch('models', 'downloads:lots is:nice').issues.map(i => [i.kind, i.text])).toEqual([['value', 'downloads:lots'], ['value', 'is:nice']]);
        expect(compileSearch('models', 'downloads:> license:').issues).toEqual([]);
        expect(compileSearch('models', 'https://example.com').issues).toEqual([]);
    });
});

describe('order', () => {
    const list = [
        model({ id: '1', name: 'Tiny Chat', description: 'Trained on claude output', downloads: 9_000_000 }),
        model({ id: '2', name: 'acme/claude-clone', provider: 'Acme', downloads: 500 }),
        model({ id: '3', name: 'Anthropic: Claude Opus', provider: 'Anthropic', downloads: null }),
        model({ id: '4', name: 'Claude', provider: 'Anthropic', downloads: 10 }),
    ];

    it('puts the exact name first and a mention in the description last, whatever the downloads', () => {
        expect(sortByMatch('models', list, 'claude').map(m => m.id)).toEqual(['4', '2', '3', '1']);
    });

    it('puts the maker above models that only mention it', () => {
        const openai = [
            model({ id: 'copy', name: 'somebody/openai-copy', provider: 'somebody', downloads: 1_000_000 }),
            model({ id: 'own', name: 'OpenAI: Whisper', provider: 'OpenAI', downloads: 5 }),
        ];
        expect(sortByMatch('models', openai, 'openai').map(m => m.id)).toEqual(['own', 'copy']);
    });

    it('gives the same first results without sorting everything', () => {
        const many = Array.from({ length: 50 }, (_, i) => model({ id: `n${i}`, name: i % 7 ? `x claude ${i}` : `claude ${i}`, downloads: (i * 37) % 11 }));
        expect(names(bestMatches('models', many, 'claude', 5))).toEqual(names(sortByMatch('models', many, 'claude').slice(0, 5)));
    });
});

describe('order of servers', () => {
    it("puts the vendor's own server before others with its name, then the more trusted one", () => {
        const list = [
            baseServer({ id: 'io.github.x/figma', name: 'figma', source: 'pulsemcp' }),
            baseServer({ id: 'io.github.y/figma', name: 'figma', source: 'pulsemcp, awesome-mcp' }),
            baseServer({ id: 'com.figma.mcp/mcp', name: 'com.figma.mcp/mcp' }),
        ];
        expect(sortByMatch('mcp', list, 'figma').map(s => s.id)).toEqual(['com.figma.mcp/mcp', 'io.github.y/figma', 'io.github.x/figma']);
    });
});

describe('searchRecords', () => {
    it('returns the same list when nothing was asked', () => {
        const list = [model()];
        for (const query of ['', '   ', 'license:']) expect(searchRecords('models', list, query)).toBe(list);
    });
});
