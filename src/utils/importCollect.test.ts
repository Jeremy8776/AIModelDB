import { describe, expect, it } from 'vitest';
import { MCPServer, Model, Skill } from '../types';
import { appendMCPServers, appendSkills } from './entityMerge';
import { buildDatabaseExportBundle } from './exportBundle';
import { collectImport, detectKind } from './importCollect';
import { toNormalizedModel } from './importNormalization';
import { ImportError, parseImportText } from './importParse';
import { performMergeBatch } from './mergeLogic';

/** Every field of Model, so a field that import drops fails the round trip. */
const fullModel: Required<Model> = {
    id: 'hf/acme/widget-lora',
    mergedIds: ['civitai-widget-lora'],
    name: 'Widget LoRA',
    description: 'Line one\n\n**Bold** stays, 通义 too',
    provider: 'Acme',
    domain: 'LoRA',
    source: 'civitai, huggingface',
    url: 'https://huggingface.co/acme/widget-lora',
    repo: 'https://github.com/acme/widget-lora',
    license: {
        name: 'CC-BY-NC-4.0', type: 'Non-Commercial', commercial_use: false, attribution_required: true,
        share_alike: false, copyleft: false, url: 'https://creativecommons.org/licenses/by-nc/4.0/', notes: null,
    },
    pricing: [
        { model: 'Input', unit: '1M tokens', input: 0, output: 0.5, cacheRead: 0.1, cacheWrite: 1.25, flat: null, currency: 'USD', notes: null, url: 'https://acme.test/pricing' },
        { model: 'Batch', unit: '1M tokens', input: 1, output: 2, currency: 'EUR', byMaker: true, source: 'models.dev', checkedAt: '2026-12-31' },
    ],
    updated_at: '2026-06-01T10:11:12.000Z',
    release_date: '2025-01-02',
    tags: ['lora', 'style, mixed'],
    parameters: '8x7B',
    context_window: '32768',
    max_output: 8192,
    knowledge_cutoff: '2025-10-31',
    retirements: [{ host: 'OpenRouter', date: '2027-03-30', url: 'https://openrouter.ai/acme/widget' }],
    indemnity: 'None',
    data_provenance: 'Licensed images',
    usage_restrictions: ['No biometric use'],
    hosting: { weights_available: true, api_available: false, on_premise_friendly: true, providers: ['Replicate'] },
    downloads: 1234,
    benchmarks: [{ name: 'MMLU', score: 88.1, unit: '%', source: 'card' }, { name: 'Elo', score: '1200+' }],
    analytics: { likes: 12, trend: 'up' },
    isFavorite: true,
    isNSFWFlagged: true,
    nsfwOverride: 'safe',
    flaggedImageUrls: ['https://img.test/a.png'],
    editedFields: ['tags'],
    images: ['https://img.test/a.png', 'https://img.test/b.mp4'],
    links: [{ label: 'Docs', url: 'https://acme.test/docs' }],
    source_stats: { huggingface: { downloads: 1000, updated_at: '2026-06-01' }, civitai: { downloads: 234 } },
};

const fullServer: Required<MCPServer> = {
    id: 'io.github.acme/files',
    mergedIds: ['other/record'],
    name: 'Acme Files',
    description: 'Reads files',
    version: '1.2.0',
    repository: { url: 'git+https://github.com/acme/files.git', source: 'github' },
    websiteUrl: 'https://acme.test',
    packages: [{
        registryType: 'npm', identifier: '@acme/files', version: '1.2.0', runtimeHint: 'node', transport: { type: 'stdio' },
        runtimeArguments: [{ type: 'named', name: '--root', variables: { dir: { description: 'Folder', isRequired: true } } }],
        environmentVariables: [{ name: 'TOKEN', isSecret: true }],
    }],
    remotes: [{ type: 'streamable-http', url: 'https://acme.test/mcp', headers: [{ name: 'Authorization', isSecret: true }] }],
    capabilities: ['tools'],
    source: 'mcp-registry, npm',
    publishedAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-02-01T00:00:00Z',
    namespaceVerified: true,
    imageVerified: false,
    directoryVerified: false,
    license: { name: 'MIT', type: 'OSI', commercial_use: true, attribution_required: true, share_alike: false, copyleft: false },
    tags: ['files'],
    downloads: 50,
    isFavorite: true,
    editedFields: ['description'],
    _meta: { 'mcp-registry': { subfolder: 'src/files' } },
};

const fullSkill: Required<Skill> = {
    id: 'acme/skills/report',
    mergedIds: ['other/record'],
    name: 'Report',
    description: null,
    type: 'plugin',
    origin: 'community-curated',
    family: 'acme',
    triggers: ['write a report'],
    capabilities: ['docs'],
    requires: { mcps: ['io.github.acme/files'], runtimes: ['claude-code'] },
    install_command: '/plugin install report',
    source: 'cowork',
    source_repo: { owner: 'acme', repo: 'skills', path: 'report', sha: 'abc' },
    redistributable: 'metadata-only',
    license: { name: 'Apache-2.0', type: 'OSI', commercial_use: true, attribution_required: true, share_alike: false, copyleft: false },
    tags: ['writing'],
    updated_at: '2026-03-01',
    isFavorite: true,
    editedFields: ['family'],
    _meta: { cowork: { rank: 3 } },
};

const throughFile = (value: unknown) => parseImportText(JSON.stringify(value, null, 2), 'export.json');
const codeOf = (run: () => unknown) => {
    try {
        run();
    } catch (error) {
        return (error as ImportError).code;
    }
    return undefined;
};

describe('export then import', () => {
    it('restores the full database bundle into an empty database without loss', () => {
        const bundle = buildDatabaseExportBundle([fullModel], [fullServer], [fullSkill]);
        const batch = collectImport(throughFile(bundle), 'models');

        expect(batch.skipped).toBe(0);
        // The merge path normalises again, as useModelMerge does.
        expect(performMergeBatch([], batch.models.map((m, i) => toNormalizedModel(m, i)), true).models).toEqual([fullModel]);
        expect(appendMCPServers([], batch.mcpServers)).toEqual([fullServer]);
        expect(appendSkills([], batch.skills)).toEqual([fullSkill]);
    });

    it('restores each single-list export, whichever tab it is opened from', () => {
        expect(collectImport(throughFile([fullModel]), 'skills').models).toEqual([fullModel]);
        expect(collectImport(throughFile([fullServer]), 'models').mcpServers).toEqual([fullServer]);
        expect(collectImport(throughFile([fullSkill]), 'models').skills).toEqual([fullSkill]);
    });

    it('does not lock fields that the exported record had not edited', () => {
        const { editedFields: _edited, ...unedited } = fullModel;
        expect(collectImport([unedited]).models[0].editedFields).toBeUndefined();
    });

    it('does not damage the stored licence when merged over an existing record', () => {
        const stored: Model = { ...fullModel, editedFields: undefined };
        const [merged] = performMergeBatch([stored], collectImport(throughFile([stored])).models, true).models;
        expect(merged.license).toMatchObject({ name: 'CC-BY-NC-4.0', type: 'Non-Commercial', commercial_use: false });
        expect(merged.hosting.api_available).toBe(false);
        expect(merged.domain).toBe('LoRA');
        expect(merged.editedFields).toBeUndefined();
    });
});

describe('untrusted records', () => {
    it('drops unsafe URLs and keeps the rest of the record', () => {
        const [model] = collectImport([{
            ...fullModel,
            url: 'java\nscript:alert(1)',
            repo: 'file:///c:/windows',
            images: ['data:image/svg+xml,<svg/>', 'https://img.test/ok.png'],
            links: [{ label: 'bad', url: 'javascript:alert(1)' }, { label: 'ok', url: 'https://ok.test' }],
        }]).models;
        expect(model.url).toBeUndefined();
        expect(model.repo).toBeUndefined();
        expect(model.images).toEqual(['https://img.test/ok.png']);
        expect(model.links).toEqual([{ label: 'ok', url: 'https://ok.test' }]);
        expect(model.name).toBe('Widget LoRA');

        const [server] = collectImport([{
            ...fullServer, websiteUrl: 'javascript:alert(1)', repository: { url: 'data:text/html,x', source: 'github' },
            remotes: [{ type: 'sse', url: 'javascript:alert(1)' }],
        }]).mcpServers;
        expect(server).toMatchObject({ websiteUrl: null, repository: null, remotes: [] });
    });

    it('drops prototype keys and fields of the wrong type', () => {
        const text = JSON.stringify([{ ...fullModel, downloads: 'many', tags: ['ok', 7], analytics: 0 }])
            .replace('"analytics":0', '"analytics":{"__proto__":{"polluted":1},"constructor":"x","likes":3}');
        const [model] = collectImport(parseImportText(text)).models;
        expect(Object.keys(model.analytics ?? {})).toEqual(['likes']);
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
        expect(model.downloads).toBeUndefined();
        expect(model.tags).toEqual(['ok']);
    });

    it('caps very long text', () => {
        const [model] = collectImport([{ ...fullModel, description: 'x'.repeat(300_000) }]).models;
        expect(model.description).toHaveLength(100_000);
    });
});

describe('lists without a clear kind', () => {
    it('follows the tab for rows that could be anything', () => {
        const rows = parseImportText('name,description,url,repository,tags\nFiles,Reads files,https://a.test,https://github.com/a/b,"x;y"');
        expect(collectImport(rows, 'models').models[0]).toMatchObject({ name: 'Files', tags: ['x', 'y'] });
        expect(collectImport(rows, 'mcp').mcpServers[0]).toMatchObject({
            id: 'import/mcp/files', name: 'Files', websiteUrl: 'https://a.test',
            repository: { url: 'https://github.com/a/b', source: 'github' }, tags: ['x', 'y'],
        });
        expect(collectImport(rows, 'skills').skills[0]).toMatchObject({ id: 'import/skill/files', type: 'skill', origin: 'third-party' });
    });

    it('keeps a models spreadsheet as models when opened from another tab', () => {
        expect(collectImport([{ 'Model Name': 'A', Provider: 'B' }], 'mcp').models).toHaveLength(1);
        expect(detectKind({ name: 'A' })).toBeNull();
    });

    it('gives a sparse record the kind of the list it is in', () => {
        const batch = collectImport([{ id: 'a', name: 'A', source: 'npm' }, fullServer], 'models');
        expect(batch.mcpServers.map(s => s.id)).toEqual(['a', fullServer.id]);
    });
});

describe('nothing to import', () => {
    it('says why', () => {
        expect(codeOf(() => collectImport([]))).toBe('empty');
        expect(codeOf(() => collectImport({ error: 'not found' }))).toBe('unrecognised');
        expect(codeOf(() => collectImport('text'))).toBe('unrecognised');
        expect(codeOf(() => collectImport([{ colour: 'red' }, 3]))).toBe('noNames');
    });

    it('counts the records it leaves out', () => {
        expect(collectImport([fullModel, { colour: 'red' }]).skipped).toBe(1);
    });
});
