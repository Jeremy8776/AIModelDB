import { COMMERCIAL_API_LICENSE } from '../services/api/fetchers/providers/_shared';
import { UNKNOWN_LICENSE } from '../services/api/utils/license-utils';
import { describe, it, expect } from 'vitest';
import { dedupe, domainsCompatible, isPlaceholderLicense, matchExistingIndex, mergeRecords, performMergeBatch, pickMergedDomain, pickRicherDescription } from '../utils/mergeLogic';
import { Model, LicenseInfo, Hosting } from '../types';

// Helper to create a minimal valid model
function createModel(overrides: Partial<Model> = {}): Model {
    const defaultLicense: LicenseInfo = {
        name: 'MIT',
        type: 'OSI',
        commercial_use: true,
        attribution_required: false,
        share_alike: false,
        copyleft: false,
    };
    const defaultHosting: Hosting = {
        weights_available: true,
        api_available: true,
        on_premise_friendly: true,
    };
    return {
        id: 'test-id-' + Math.random().toString(36).substring(7),
        name: 'Test Model',
        provider: 'TestProvider',
        domain: 'LLM',
        source: 'test',
        license: defaultLicense,
        hosting: defaultHosting,
        ...overrides,
    };
}

describe('matchExistingIndex', () => {
    it('should match by exact id', () => {
        const existing = [
            createModel({ id: 'model-1', name: 'Model A' }),
            createModel({ id: 'model-2', name: 'Model B' }),
        ];
        const incoming = createModel({ id: 'model-2', name: 'Different Name' });

        const result = matchExistingIndex(existing, incoming, false);
        expect(result).toBe(1);
    });

    it('should match by repo', () => {
        const existing = [
            createModel({ id: '1', repo: 'https://github.com/org/model-a' }),
            createModel({ id: '2', repo: 'https://github.com/org/model-b' }),
        ];
        const incoming = createModel({ id: '3', source: 'Other Source', repo: 'https://github.com/org/model-b' });

        const result = matchExistingIndex(existing, incoming, false);
        expect(result).toBe(1);
    });

    it('should match by url', () => {
        const existing = [
            createModel({ id: '1', url: 'https://huggingface.co/model-a' }),
            createModel({ id: '2', url: 'https://huggingface.co/model-b' }),
        ];
        const incoming = createModel({ id: '3', source: 'Other Source', url: 'https://huggingface.co/model-b' });

        const result = matchExistingIndex(existing, incoming, false);
        expect(result).toBe(1);
    });

    it('should match by normalized name when autoMergeDuplicates is true', () => {
        const existing = [
            createModel({ id: '1', name: 'GPT-4', provider: 'OpenAI' }),
        ];
        const incoming = createModel({ id: '2', name: 'gpt-4', provider: 'OpenAI' });

        const result = matchExistingIndex(existing, incoming, true);
        expect(result).toBe(0);
    });

    it('should not match by name when autoMergeDuplicates is false', () => {
        const existing = [
            createModel({ id: '1', name: 'GPT-4', provider: 'OpenAI' }),
        ];
        const incoming = createModel({ id: '2', name: 'gpt-4', provider: 'OpenAI' });

        const result = matchExistingIndex(existing, incoming, false);
        expect(result).toBe(-1);
    });

    it('should return -1 when no match found', () => {
        const existing = [
            createModel({ id: '1', name: 'Model A' }),
        ];
        const incoming = createModel({ id: '2', name: 'Model B' });

        const result = matchExistingIndex(existing, incoming, false);
        expect(result).toBe(-1);
    });

    it('should require same domain for name matching', () => {
        const existing = [
            createModel({ id: '1', name: 'FLUX', domain: 'ImageGen' }),
        ];
        const incoming = createModel({ id: '2', name: 'FLUX', domain: 'LLM' });

        // Different domains should not match even with same name
        const result = matchExistingIndex(existing, incoming, true);
        expect(result).toBe(-1);
    });
});

describe('mergeRecords', () => {
    it('should prefer incoming values for dynamic fields like parameters', () => {
        // Dynamic fields (parameters, downloads, etc.) prefer incoming to get fresh data from sources
        const existing = createModel({
            name: 'Existing Name',
            provider: 'Existing Provider',
            parameters: '7B',
        });
        const incoming = createModel({
            name: 'Incoming Name',
            provider: 'Incoming Provider',
            parameters: '13B',
        });

        const result = mergeRecords(existing, incoming);

        // Identity fields (name, provider) prefer existing
        expect(result.name).toBe('Existing Name');
        expect(result.provider).toBe('Existing Provider');
        // Dynamic fields (parameters) prefer incoming for fresh data
        expect(result.parameters).toBe('13B');
    });

    it('should fill in missing values from incoming', () => {
        const existing = createModel({
            name: 'Model',
            parameters: undefined,
            context_window: undefined,
        });
        const incoming = createModel({
            name: 'Model',
            parameters: '7B',
            context_window: '8192',
        });

        const result = mergeRecords(existing, incoming);

        expect(result.parameters).toBe('7B');
        expect(result.context_window).toBe('8192');
    });

    it('should merge tags without duplicates', () => {
        const existing = createModel({
            tags: ['llm', 'chat', 'english'],
        });
        const incoming = createModel({
            tags: ['llm', 'multilingual', 'new-tag'],
        });

        const result = mergeRecords(existing, incoming);

        expect(result.tags).toHaveLength(5);
        expect(result.tags).toContain('llm');
        expect(result.tags).toContain('chat');
        expect(result.tags).toContain('multilingual');
        expect(result.tags).toContain('new-tag');
    });

    it('should merge usage restrictions', () => {
        const existing = createModel({
            usage_restrictions: ['no-violence'],
        });
        const incoming = createModel({
            usage_restrictions: ['no-violence', 'no-nsfw'],
        });

        const result = mergeRecords(existing, incoming);

        expect(result.usage_restrictions).toContain('no-violence');
        expect(result.usage_restrictions).toContain('no-nsfw');
        expect(result.usage_restrictions?.length).toBe(2);
    });

    it('should merge hosting providers', () => {
        const existing = createModel({
            hosting: {
                weights_available: true,
                api_available: false,
                on_premise_friendly: true,
                providers: ['HuggingFace'],
            },
        });
        const incoming = createModel({
            hosting: {
                weights_available: false,
                api_available: true,
                on_premise_friendly: false,
                providers: ['Replicate', 'HuggingFace'],
            },
        });

        const result = mergeRecords(existing, incoming);

        expect(result.hosting.weights_available).toBe(true);
        expect(result.hosting.api_available).toBe(true);
        expect(result.hosting.providers).toContain('HuggingFace');
        expect(result.hosting.providers).toContain('Replicate');
        expect(result.hosting.providers?.length).toBe(2);
    });

    it('should merge pricing without duplicates', () => {
        const existing = createModel({
            pricing: [
                { unit: 'token', input: 0.01, output: 0.02, currency: 'USD' },
            ],
        });
        const incoming = createModel({
            pricing: [
                { unit: 'token', input: 0.01, output: 0.02, currency: 'USD' }, // Duplicate
                { unit: 'month', flat: 20, currency: 'USD' }, // New
            ],
        });

        const result = mergeRecords(existing, incoming);

        expect(result.pricing?.length).toBe(2);
    });

    it('should prefer English description over CJK', () => {
        const existing = createModel({
            description: '这是中文描述',
        });
        const incoming = createModel({
            description: 'This is an English description',
        });

        const result = mergeRecords(existing, incoming);

        expect(result.description).toBe('This is an English description');
    });

    it('should prefer existing English description over incoming CJK', () => {
        // Sync direction shouldn't matter — English wins regardless
        const existing = createModel({
            description: 'This is an English description',
        });
        const incoming = createModel({
            description: '这是中文描述',
        });

        const result = mergeRecords(existing, incoming);

        expect(result.description).toBe('This is an English description');
    });

    it('should preserve user-edited fields from incoming sync data', () => {
        // User edited the description and parameters, marked via editedFields.
        // A subsequent sync brings new values, which must NOT overwrite them.
        const existing = createModel({
            description: 'User-curated description',
            parameters: '70B',
            context_window: '8192',
            editedFields: ['description', 'parameters'],
        });
        const incoming = createModel({
            description: 'Auto-fetched description from source',
            parameters: '7B',
            context_window: '32768',
        });

        const result = mergeRecords(existing, incoming);

        // Protected fields stay as the user left them
        expect(result.description).toBe('User-curated description');
        expect(result.parameters).toBe('70B');
        // Unprotected dynamic field still takes the fresh value
        expect(result.context_window).toBe('32768');
        // editedFields persists for future syncs
        expect(result.editedFields).toEqual(expect.arrayContaining(['description', 'parameters']));
    });

    it('should let uploaded custom fields enhance synced records and protect them from later syncs', () => {
        const synced = createModel({
            id: 'hf-custom/llama',
            name: 'Custom Llama',
            source: 'HuggingFace',
            description: 'Synced description',
            parameters: '7B',
        });
        const uploaded = createModel({
            id: 'hf-custom/llama',
            name: 'Custom Llama',
            source: 'Import',
            description: 'User uploaded description',
            parameters: '13B',
            editedFields: ['description', 'parameters'],
        });

        const importedMerge = mergeRecords(synced, uploaded);
        expect(importedMerge.description).toBe('User uploaded description');
        expect(importedMerge.parameters).toBe('13B');
        expect(importedMerge.source).toContain('HuggingFace');
        expect(importedMerge.source).toContain('Import');
        expect(importedMerge.editedFields).toEqual(expect.arrayContaining(['description', 'parameters']));

        const laterSync = createModel({
            id: 'hf-custom/llama',
            name: 'Custom Llama',
            source: 'HuggingFace',
            description: 'Later synced description',
            parameters: '70B',
        });

        const afterLaterSync = mergeRecords(importedMerge, laterSync);
        expect(afterLaterSync.description).toBe('User uploaded description');
        expect(afterLaterSync.parameters).toBe('13B');
    });
});

describe('performMergeBatch', () => {
    it('should add new models', () => {
        const current = [createModel({ id: '1', name: 'Model A' })];
        const newModels = [createModel({ id: '2', name: 'Model B' })];

        const result = performMergeBatch(current, newModels, false);

        expect(result.added).toBe(1);
        expect(result.updated).toBe(0);
        expect(result.models.length).toBe(2);
    });

    it('should update existing models', () => {
        const current = [createModel({ id: '1', name: 'Model A', parameters: undefined })];
        const newModels = [createModel({ id: '1', name: 'Model A', parameters: '7B' })];

        const result = performMergeBatch(current, newModels, false);

        expect(result.added).toBe(0);
        expect(result.updated).toBe(1);
        expect(result.models[0].parameters).toBe('7B');
    });

    it('should dedupe results', () => {
        const current = [
            createModel({ id: '1', name: 'GPT-4', provider: 'OpenAI' }),
        ];
        const newModels = [
            createModel({ id: '2', name: 'gpt-4', provider: 'openai' }), // Duplicate by name
        ];

        const result = performMergeBatch(current, newModels, true);

        // With autoMergeDuplicates=true, it should merge instead of add
        expect(result.updated).toBe(1);
        expect(result.added).toBe(0);
        expect(result.duplicates).toBe(1);
    });

    it('should not collapse same-name records from different providers when auto merge is disabled', () => {
        const current = [
            createModel({ id: '1', name: 'Atlas', provider: 'Provider A', domain: 'LLM' }),
        ];
        const newModels = [
            createModel({ id: '2', name: 'Atlas', provider: 'Provider B', domain: 'ImageGen' }),
        ];

        const result = performMergeBatch(current, newModels, false);

        expect(result.added).toBe(1);
        expect(result.updated).toBe(0);
        expect(result.models).toHaveLength(2);
    });

    it('should not mutate input arrays', () => {
        const current = [createModel({ id: '1' })];
        const newModels = [createModel({ id: '2' })];
        const originalLength = current.length;

        performMergeBatch(current, newModels, false);

        expect(current.length).toBe(originalLength);
    });
});

describe('domain refinement on merge', () => {
    it('treats LLM, VLM and Multimodal as one family for matching', () => {
        expect(domainsCompatible('VLM', 'Multimodal')).toBe(true);
        expect(domainsCompatible('LLM', 'Multimodal')).toBe(true);
        expect(domainsCompatible('LLM', 'ImageGen')).toBe(false);
        expect(domainsCompatible('Decision', 'LLM')).toBe(false);
        expect(domainsCompatible(undefined, 'LLM')).toBe(true);
    });

    it('lets a re-sync move a stored VLM record to Multimodal', () => {
        expect(pickMergedDomain('VLM', 'Multimodal')).toBe('Multimodal');
        expect(pickMergedDomain('LLM', 'VLM')).toBe('VLM');
        expect(pickMergedDomain('Other', 'Decision')).toBe('Decision');
        expect(pickMergedDomain('VLM', 'Decision')).toBe('Decision');
    });

    it('lets a re-sync replace the legacy Vision label, but not with "Other"', () => {
        expect(pickMergedDomain('Vision', 'VLM')).toBe('VLM');
        expect(pickMergedDomain('Vision', 'ImageGen')).toBe('ImageGen');
        expect(pickMergedDomain('Vision', 'Other')).toBe('Vision');
    });

    it('does not downgrade a more specific stored domain', () => {
        expect(pickMergedDomain('Multimodal', 'LLM')).toBe('Multimodal');
        expect(pickMergedDomain('ImageGen', 'LLM')).toBe('ImageGen');
        expect(pickMergedDomain('Decision', 'Other')).toBe('Decision');
        expect(pickMergedDomain('Decision', 'Multimodal')).toBe('Decision');
    });
});

describe('the same model from several sources', () => {
    const apiLicense: LicenseInfo = {
        name: 'Proprietary', type: 'Proprietary', commercial_use: true, attribution_required: true,
        share_alike: false, copyleft: false, notes: 'Commercial API access; see provider terms.',
    };
    const openRouter = createModel({
        id: 'openrouter:anthropic/claude-sonnet-4', name: 'Anthropic: Claude Sonnet 4', provider: 'Anthropic',
        domain: 'Multimodal', source: 'OpenRouter', url: 'https://openrouter.ai/anthropic/claude-sonnet-4',
        description: 'A real description.', context_window: '200000', license: apiLicense,
        pricing: [{ unit: '1M tokens', input: 3, output: 15, currency: 'USD' }],
    });
    const artificialAnalysis = createModel({
        id: 'aa-claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'Anthropic', domain: 'LLM',
        source: 'ArtificialAnalysis', url: 'https://artificialanalysis.ai/models/claude-sonnet-4',
        description: null, context_window: null, pricing: [], license: apiLicense,
        benchmarks: [{ name: 'Quality Index', score: 60, source: 'ArtificialAnalysis' }],
    });

    it('matches OpenRouter\'s "Vendor: Name" against the plain name from other sources', () => {
        expect(dedupe([openRouter, artificialAnalysis])).toHaveLength(1);
        expect(dedupe([artificialAnalysis, openRouter])).toHaveLength(1);
    });

    it('credits every source and keeps a link for each', () => {
        const [merged] = dedupe([openRouter, artificialAnalysis]);
        expect(merged.source).toBe('ArtificialAnalysis, OpenRouter');
        expect(merged.links?.map(l => l.url)).toEqual([
            'https://openrouter.ai/anthropic/claude-sonnet-4',
            'https://artificialanalysis.ai/models/claude-sonnet-4',
        ]);
    });

    it('fills blanks from either side and never scrubs a known value with an empty one', () => {
        for (const order of [[openRouter, artificialAnalysis], [artificialAnalysis, openRouter]]) {
            const [merged] = dedupe(order);
            expect(merged.description).toBe('A real description.');
            expect(merged.context_window).toBe('200000');
            expect(merged.pricing).toHaveLength(1);
            expect(merged.benchmarks?.[0].name).toBe('Quality Index');
            expect(merged.domain).toBe('Multimodal');
        }
    });

    it('keeps the stored record intact when a sparse source arrives later (live sync update)', () => {
        const stored = performMergeBatch([], [openRouter], true).models;
        const after = performMergeBatch(stored, [artificialAnalysis], true).models;
        expect(after).toHaveLength(1);
        expect(after[0].id).toBe(openRouter.id);
        expect(after[0].pricing).toHaveLength(1);
        expect(after[0].source).toBe('ArtificialAnalysis, OpenRouter');
    });

    it('does not let a placeholder licence replace a real one, in either order', () => {
        const apache: LicenseInfo = { name: 'Apache-2.0', type: 'OSI', commercial_use: true, attribution_required: true, share_alike: false, copyleft: false };
        const hub = createModel({ id: 'meta/llama-x', name: 'Llama X 70B Instruct', provider: 'meta', source: 'HuggingFace', license: apache });
        const host = createModel({ id: 'groq:llama-x-70b-instruct', name: 'llama-x-70b-instruct', provider: 'Meta', source: 'Groq', license: apiLicense });
        expect(isPlaceholderLicense(apiLicense)).toBe(true);
        expect(isPlaceholderLicense(apache)).toBe(false);
        expect(dedupe([hub, host])[0].license.name).toBe('Apache-2.0');
        expect(dedupe([host, hub])[0].license.name).toBe('Apache-2.0');
    });
});

describe('descriptions from several sources', () => {
    const rich = 'A 70B instruction-tuned model with a 128k context window, trained for tool use and long documents.';
    const oneLine = 'Llama 3 - benchmarked LLM model (Rank #4, ELO: 1210)';

    it('keeps the fuller description when a newer source sends a one-liner', () => {
        const merged = mergeRecords(createModel({ description: rich }), createModel({ description: oneLine, source: 'artificialanalysis' }));
        expect(merged.description).toBe(rich);
    });

    it('takes the fuller description when it arrives second', () => {
        const merged = mergeRecords(createModel({ description: oneLine }), createModel({ description: rich }));
        expect(merged.description).toBe(rich);
    });

    it('lets the incoming text win a tie, ignoring white space', () => {
        expect(pickRicherDescription('same  length', 'SAME length')).toBe('SAME length');
        expect(pickRicherDescription('short', 'short      ')).toBe('short      ');
        expect(pickRicherDescription('a longer text', 'short')).toBe('a longer text');
    });
});

describe('the stand-in licence of closed API models', () => {
    const hosting = (weights_available: boolean) => ({ weights_available, api_available: true, on_premise_friendly: weights_available });
    const closed = createModel({ license: COMMERCIAL_API_LICENSE, hosting: hosting(false) });
    const unknownOpen = createModel({ license: UNKNOWN_LICENSE, hosting: hosting(true) });
    const unknownHost = createModel({ license: UNKNOWN_LICENSE, hosting: hosting(false) });

    it('goes when the weights turn out to be open, in either order', () => {
        expect(mergeRecords(closed, unknownOpen).license.name).toBe('Unknown');
        expect(mergeRecords(unknownOpen, closed).license.name).toBe('Unknown');
    });

    it('stays when a host only does not know, in either order', () => {
        expect(mergeRecords(closed, unknownHost).license.name).toBe('Proprietary');
        expect(mergeRecords(unknownHost, closed).license.name).toBe('Proprietary');
    });

    it('never touches a licence the user edited', () => {
        expect(mergeRecords({ ...closed, editedFields: ['license'] }, unknownOpen).license.name).toBe('Proprietary');
    });
});

describe('size and context window from several sources', () => {
    const from = (source: string, parameters: string | null, context_window: string | null) => createModel({ source, parameters, context_window });
    const facts = (a: Model, b: Model) => { const m = mergeRecords(a, b); return [m.parameters, m.context_window]; };

    it('a host fills a gap and never replaces a value, in either order', () => {
        const openRouter = from('OpenRouter', null, '1000000');
        const azure = from('Azure AI Foundry', null, '200000');
        expect(facts(openRouter, azure)[1]).toBe('1000000');
        expect(facts(azure, openRouter)[1]).toBe('1000000');
        expect(facts(from('OpenRouter', null, null), azure)[1]).toBe('200000');
        expect(facts(azure, from('Azure AI Foundry', null, '400000'))[1]).toBe('400000');
    });

    it('keeps the size that Hugging Face counted', () => {
        const hub = from('HuggingFace', '8.03B', null);
        expect(facts(hub, from('Ollama Library', '8B, 70B, 405B', '128K'))).toEqual(['8.03B', '128K']);
        expect(facts(hub, from('ArtificialAnalysis', '8B', null))[0]).toBe('8.03B');
        expect(facts(hub, from('HuggingFace', '8.1B', null))[0]).toBe('8.1B');
    });
});
