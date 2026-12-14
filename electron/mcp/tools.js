/**
 * MCP tool definitions (names, descriptions, JSON Schemas) served by tools/list.
 *
 * Only the shapes live here. The tools run in the renderer, where the data is
 * (src/services/mcp/agentTools.ts), reached through ./bridge.js. A test checks
 * that every name here has an implementation there.
 */

// Same list as DOMAINS in src/types/index.ts (CommonJS cannot import the TS file); a test keeps them equal.
const DOMAINS = [
    'LLM', 'Multimodal', 'VLM', 'Vision', 'ImageGen', 'VideoGen', 'Audio', 'ASR', 'TTS', '3D',
    'World/Sim', 'Decision', 'LoRA', 'FineTune', 'BackgroundRemoval', 'Upscaler', 'Other',
];

const paging = {
    limit: { type: 'integer', minimum: 1, maximum: 200, default: 25, description: 'Rows to return.' },
    offset: { type: 'integer', minimum: 0, default: 0, description: 'Rows to skip, for paging.' },
};

const license = {
    type: 'object',
    description: 'Licence facts. name is required; the rest default to the safest reading.',
    properties: {
        name: { type: 'string' },
        url: { type: 'string' },
        type: { type: 'string', enum: ['OSI', 'Copyleft', 'Non-Commercial', 'Custom', 'Proprietary'] },
        commercial_use: { type: 'boolean' },
        attribution_required: { type: 'boolean' },
        share_alike: { type: 'boolean' },
        copyleft: { type: 'boolean' },
        notes: { type: 'string' },
    },
    required: ['name'],
};

const modelFields = {
    description: { type: 'string', maxLength: 4000 },
    provider: { type: 'string' },
    domain: { type: 'string', enum: DOMAINS },
    url: { type: 'string', description: 'Official model page.' },
    repo: { type: 'string', description: 'Source repository URL.' },
    parameters: { type: 'string', description: 'Parameter count as text, for example "7B" or "1.8T".' },
    context_window: { type: 'string', description: 'Context length as text, for example "128K".' },
    release_date: { type: 'string', description: 'ISO date, YYYY-MM-DD.' },
    data_provenance: { type: 'string' },
    license,
    tags: { type: 'array', items: { type: 'string' }, maxItems: 50, description: 'Added to existing tags.' },
    usage_restrictions: { type: 'array', items: { type: 'string' }, maxItems: 50 },
    benchmarks: {
        type: 'array', maxItems: 50, description: 'Added to existing benchmark scores.',
        items: {
            type: 'object',
            properties: { name: { type: 'string' }, score: { type: ['number', 'string'] }, unit: { type: 'string' }, source: { type: 'string' } },
            required: ['name', 'score'],
        },
    },
    pricing: {
        type: 'array', maxItems: 20, description: 'Added to existing price entries.',
        items: {
            type: 'object',
            properties: {
                unit: { type: 'string', description: 'For example "1M tokens".' },
                input: { type: 'number' }, output: { type: 'number' }, flat: { type: 'number' },
                currency: { type: 'string' }, notes: { type: 'string' }, url: { type: 'string' },
            },
        },
    },
    links: {
        type: 'array', maxItems: 20,
        items: { type: 'object', properties: { label: { type: 'string' }, url: { type: 'string' } }, required: ['label', 'url'] },
    },
    hosting: {
        type: 'object',
        properties: {
            weights_available: { type: 'boolean' }, api_available: { type: 'boolean' }, on_premise_friendly: { type: 'boolean' },
            providers: { type: 'array', items: { type: 'string' } },
        },
    },
};

const evidence = {
    evidence_url: { type: 'string', description: 'Where you checked these facts. Required, recorded as a link on the record.' },
};

const readOnly = { readOnlyHint: true, openWorldHint: false };

const TOOLS = [
    {
        name: 'db_stats',
        title: 'Database overview',
        description: 'Counts of models, MCP servers and skills, with the top domains, providers and sources, and how many models have missing fields.',
        inputSchema: { type: 'object', properties: {} },
        annotations: readOnly,
    },
    {
        name: 'search_models',
        title: 'Search models',
        description: 'Search AI models by text and filters. Returns compact rows; use get_model for the full record.',
        inputSchema: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Matched against name, provider, description and tags.' },
                domain: { type: 'string', enum: DOMAINS },
                provider: { type: 'string' },
                source: { type: 'string', description: 'Only records credited to this source key, for example "huggingface".' },
                license_type: { type: 'string', enum: ['OSI', 'Copyleft', 'Non-Commercial', 'Custom', 'Proprietary'] },
                commercial_use: { type: 'boolean' },
                min_downloads: { type: 'integer', minimum: 0 },
                sort: { type: 'string', enum: ['downloads', 'release_date', 'name'], default: 'downloads' },
                ...paging,
            },
        },
        annotations: readOnly,
    },
    {
        name: 'get_model',
        title: 'Get model',
        description: 'Full record for one model by id.',
        inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        annotations: readOnly,
    },
    {
        name: 'find_incomplete_models',
        title: 'Find models with gaps',
        description: 'Models missing key fields (licence, parameters, context window, dates, tags, description), with the missing field names. Use this to choose what to enrich.',
        inputSchema: {
            type: 'object',
            properties: {
                field: { type: 'string', enum: ['license', 'parameters', 'context_window', 'release_date', 'tags', 'description', 'provider'], description: 'Only models missing this field.' },
                domain: { type: 'string', enum: DOMAINS },
                ...paging,
            },
        },
        annotations: readOnly,
    },
    {
        name: 'search_mcp_servers',
        title: 'Search MCP servers',
        description: 'Search the MCP server directory by text. Returns compact rows; use get_mcp_server for the full record.',
        inputSchema: {
            type: 'object',
            properties: { query: { type: 'string' }, source: { type: 'string' }, ...paging },
        },
        annotations: readOnly,
    },
    {
        name: 'get_mcp_server',
        title: 'Get MCP server',
        description: 'Full record for one MCP server by id.',
        inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        annotations: readOnly,
    },
    {
        name: 'search_skills',
        title: 'Search skills',
        description: 'Search agent skills, plugins, rules and prompts by text. Returns compact rows; use get_skill for the full record.',
        inputSchema: {
            type: 'object',
            properties: {
                query: { type: 'string' },
                type: { type: 'string', enum: ['skill', 'plugin', 'rule', 'prompt', 'recipe', 'app'] },
                ...paging,
            },
        },
        annotations: readOnly,
    },
    {
        name: 'get_skill',
        title: 'Get skill',
        description: 'Full record for one skill by id.',
        inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        annotations: readOnly,
    },
    {
        name: 'enrich_model',
        title: 'Enrich model',
        description: 'Add checked facts to an existing model. Single values replace blanks or stale values; lists are added to. Fields the user edited by hand are kept. Returns the fields that changed.',
        inputSchema: {
            type: 'object',
            properties: { id: { type: 'string' }, fields: { type: 'object', properties: modelFields, additionalProperties: false }, ...evidence },
            required: ['id', 'fields', 'evidence_url'],
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
        name: 'add_model',
        title: 'Add model',
        description: 'Add a model the database does not have yet. If a matching model exists, the facts are merged into it instead. Returns the stored id.',
        inputSchema: {
            type: 'object',
            properties: { name: { type: 'string' }, ...modelFields, ...evidence },
            required: ['name', 'domain', 'evidence_url'],
            additionalProperties: false,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
];

module.exports = { TOOLS, DOMAINS };
