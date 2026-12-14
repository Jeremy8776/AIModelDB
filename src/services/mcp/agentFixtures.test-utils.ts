/** Small records shared by the MCP agent tests. Not shipped: only test files import it. */
import { MCPServer, Model, Skill } from '../../types';

export const EVIDENCE = 'https://huggingface.co/meta-llama/Meta-Llama-3-8B';

export const model = (over: Partial<Model> = {}): Model => ({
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

export const completeModel = (over: Partial<Model> = {}): Model => model({
    id: 'or-claude', name: 'Claude Sonnet', provider: 'Anthropic', source: 'openrouter', downloads: 5,
    description: 'x', tags: ['chat'], parameters: '?', context_window: '200K', release_date: '2025-01-01',
    url: 'https://www.anthropic.com/claude',
    license: { name: 'Proprietary', type: 'Proprietary', commercial_use: true, attribution_required: false, share_alike: false, copyleft: false },
    ...over,
});

export const server = (over: Partial<MCPServer> = {}): MCPServer => ({
    id: 'io.github.acme/fs',
    name: 'acme-fs',
    source: 'mcp-registry',
    description: null,
    repository: { url: 'https://github.com/acme/fs', source: 'github' },
    tags: [],
    downloads: 50,
    ...over,
});

export const skill = (over: Partial<Skill> = {}): Skill => ({
    id: 'anthropic/skills/pdf',
    name: 'pdf',
    type: 'skill',
    origin: 'anthropic-official',
    source: 'anthropic-skills',
    redistributable: 'metadata-only',
    tags: [],
    ...over,
});
