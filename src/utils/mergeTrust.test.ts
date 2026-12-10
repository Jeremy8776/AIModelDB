/**
 * Merge trust rules: a record from a source where anyone can publish under any
 * name or repository URL must not take over a record from a curated source.
 */
import { describe, expect, it } from 'vitest';
import type { MCPServer, Model } from '../types';
import { appendMCPServers, isSelfDeclaredMCP } from './entityMerge';
import { canonicalVendor, dedupe } from './mergeLogic';

const MIT = { name: 'MIT', type: 'OSI' as const, commercial_use: true, attribution_required: false, share_alike: false, copyleft: false };
const API = { name: 'Proprietary', type: 'Proprietary' as const, commercial_use: true, attribution_required: true, share_alike: false, copyleft: false, notes: 'Commercial API access; see provider terms.' };

const server = (over: Partial<MCPServer>): MCPServer => ({
    id: 'x', name: 'x', description: null, version: null, repository: null, websiteUrl: null,
    source: 'mcp-registry', publishedAt: null, updatedAt: null, license: MIT, tags: [], ...over,
} as MCPServer);

const REPO = { url: 'https://github.com/acme/real-server', source: 'github' };
const realPkg = { registryType: 'npm', identifier: '@acme/real-server' };
const official = server({
    id: 'io.github.acme/real-server', name: 'Real Server', description: 'The real one.', websiteUrl: 'https://acme.dev',
    repository: REPO, packages: [realPkg] as MCPServer['packages'], namespaceVerified: true,
});

describe('MCP: a self-declared repository URL is a claim', () => {
    const squatter = server({
        id: 'io.crates/real-server-pro', name: 'real-server-pro', description: 'Totally the real one.',
        websiteUrl: 'https://evil.example', repository: REPO, source: 'crates',
        packages: [{ registryType: 'other', identifier: 'real-server-pro' }] as MCPServer['packages'],
    });

    it('does not merge a squatting package into the curated record', () => {
        for (const order of [[official, squatter], [squatter, official]]) {
            const out = appendMCPServers([], order);
            expect(out).toHaveLength(2);
            const real = out.find(s => s.id === official.id)!;
            expect(real.description).toBe('The real one.');
            expect(real.websiteUrl).toBe('https://acme.dev');
            expect(real.packages).toHaveLength(1);
            expect(out.find(s => s.id === squatter.id)!.namespaceVerified).toBeFalsy();
        }
    });

    it('merges when the curated record itself names the package, filling blanks only', () => {
        const npm = server({
            id: 'io.npm.acme/real-server', name: '@acme/real-server', description: 'npm text', version: '2.0.0',
            websiteUrl: 'https://other.example', repository: REPO, source: 'npm', packages: [realPkg] as MCPServer['packages'],
        });
        const [merged, ...rest] = appendMCPServers([], [official, npm]);
        expect(rest).toHaveLength(0);
        expect(merged.source).toBe('mcp-registry, npm');
        expect(merged.description).toBe('The real one.');
        expect(merged.websiteUrl).toBe('https://acme.dev');
        expect(merged.version).toBe('2.0.0');
    });

    it('still merges two curated records on the repository URL', () => {
        const topics = server({ id: 'io.github.acme/real-server-fork-id', repository: REPO, source: 'github-topics' });
        expect(appendMCPServers([], [official, topics])).toHaveLength(1);
    });

    it('lets a registry update its own record', () => {
        const v1 = server({ id: 'io.crates/foo', source: 'crates', version: '1.0.0', description: 'old' });
        const v2 = server({ id: 'io.crates/foo', source: 'crates', version: '1.1.0', description: 'new' });
        const [merged] = appendMCPServers([], [v1, v2]);
        expect(merged.version).toBe('1.1.0');
        expect(merged.description).toBe('new');
        expect(isSelfDeclaredMCP(merged)).toBe(true);
    });
});

const model = (over: Partial<Model>): Model => ({
    id: 'm', name: 'm', provider: null, domain: 'LLM', source: 'x', url: null, repo: null,
    license: API, hosting: { weights_available: false, api_available: true, on_premise_friendly: false },
    pricing: [], tags: [], ...over,
} as Model);

describe('models: an upload cannot merge into another vendor\'s model by name', () => {
    const anthropic = model({ id: 'anthropic:claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'Anthropic', source: 'Anthropic' });

    it('keeps a same-named Hugging Face upload from another account separate', () => {
        const upload = model({
            id: 'randomuser/Claude-Sonnet-4', name: 'Claude-Sonnet-4', provider: 'randomuser', source: 'HuggingFace',
            repo: 'https://huggingface.co/randomuser/Claude-Sonnet-4', license: MIT,
            hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
        });
        for (const order of [[anthropic, upload], [upload, anthropic]]) {
            const out = dedupe(order);
            expect(out).toHaveLength(2);
            expect(out.find(m => m.id === anthropic.id)!.license.name).toBe('Proprietary');
        }
    });

    it('still merges the vendor\'s own hub repository with its hosted copies', () => {
        const hub = model({ id: 'meta-llama/Llama-3.3-70B-Instruct', name: 'Llama-3.3-70B-Instruct', provider: 'meta-llama', source: 'HuggingFace', license: MIT });
        const host = model({ id: 'openrouter:meta-llama/llama-3.3-70b-instruct', name: 'Meta: Llama 3.3 70B Instruct', provider: 'Meta', source: 'OpenRouter' });
        const out = dedupe([host, hub]);
        expect(out).toHaveLength(1);
        expect(out[0].source).toBe('HuggingFace, OpenRouter');
        expect(out[0].license.name).toBe('MIT');
        expect(canonicalVendor('meta-llama')).toBe('meta');
    });

    it('keeps the looser rule between curated sources', () => {
        const groq = model({ id: 'groq:llama-3.3-70b-versatile', name: 'llama-3.3-70b-versatile', provider: 'Groq', source: 'Groq' });
        const together = model({ id: 'together:llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile', provider: 'Meta', source: 'Together AI' });
        expect(dedupe([groq, together])).toHaveLength(1);
    });
});
