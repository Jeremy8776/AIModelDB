/**
 * MCP tool definitions (names, descriptions, input and output JSON Schemas)
 * served by tools/list.
 *
 * Only the shapes live here. The tools run in the renderer, where the data is
 * (src/services/mcp/agentTools.ts), reached over IPC from ./index.js. A test
 * checks that every name here has an implementation there.
 *
 * Invariants:
 * - Every tool has an outputSchema (./output-schemas.js).
 * - A tool is a write tool exactly when annotations.readOnlyHint is false.
 *   Read-only connections never see or run write tools (see WRITE_TOOLS).
 * - Input schemas carry the same bounds as the zod validators in
 *   src/services/mcp/agentWrites.ts and agentEntityWrites.ts, so an agent that
 *   follows tools/list is not refused for a value the schema allowed.
 */
const { OUTPUT_SCHEMAS } = require('./output-schemas');

// Same list as DOMAINS in src/types/index.ts (CommonJS cannot import the TS file); a test keeps them equal.
const DOMAINS = [
    'LLM', 'Multimodal', 'VLM', 'Vision', 'ImageGen', 'VideoGen', 'Audio', 'ASR', 'TTS', '3D',
    'World/Sim', 'Decision', 'Embedding', 'Classifier', 'LoRA', 'FineTune', 'BackgroundRemoval', 'Upscaler', 'Other',
];

const str = (maxLength, extra = {}) => ({ type: 'string', maxLength, ...extra });
const short = (extra = {}) => str(200, extra);
const url = (extra = {}) => str(2000, extra);
const isoDate = (description) => ({ type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description });
const amount = { type: 'number', minimum: 0 };

const paging = {
    limit: { type: 'integer', minimum: 1, maximum: 200, default: 25, description: 'Rows to return.' },
    offset: { type: 'integer', minimum: 0, default: 0, description: 'Rows to skip, for paging.' },
};

const license = {
    type: 'object',
    description: 'Licence facts. name is required; the rest default to the safest reading.',
    properties: {
        name: short(),
        url: url(),
        type: { type: 'string', enum: ['OSI', 'Copyleft', 'Non-Commercial', 'Custom', 'Proprietary'] },
        commercial_use: { type: 'boolean' },
        attribution_required: { type: 'boolean' },
        share_alike: { type: 'boolean' },
        copyleft: { type: 'boolean' },
        notes: str(1000),
    },
    required: ['name'],
    additionalProperties: false,
};

const modelFields = {
    description: { type: 'string', maxLength: 4000 },
    provider: short({ description: 'Fills a blank provider only: an existing provider is identity.' }),
    domain: { type: 'string', enum: DOMAINS },
    url: url({ description: 'Official model page.' }),
    repo: url({ description: 'Source repository URL.' }),
    parameters: str(40, { description: 'Parameter count as text, for example "7B" or "1.8T".' }),
    context_window: str(40, { description: 'Context length as text, for example "128K".' }),
    release_date: isoDate('A real date, YYYY-MM-DD. Replaces the stored date unless the user edited it.'),
    data_provenance: str(2000),
    license,
    tags: { type: 'array', items: short(), maxItems: 50, description: 'Added to existing tags.' },
    usage_restrictions: { type: 'array', items: str(500), maxItems: 50 },
    benchmarks: {
        type: 'array', maxItems: 50, description: 'Added to existing benchmark scores. A benchmark the record already has is kept as stored.',
        items: {
            type: 'object',
            properties: { name: short(), score: { type: ['number', 'string'], maxLength: 40 }, unit: str(40), source: str(2000) },
            required: ['name', 'score'],
            additionalProperties: false,
        },
    },
    pricing: {
        type: 'array', maxItems: 20, description: 'Added to existing price entries. A price the record already has is not added again.',
        items: {
            type: 'object',
            properties: {
                unit: str(80, { description: 'For example "1M tokens".' }),
                input: amount, output: amount, flat: amount,
                currency: str(10), notes: str(500), url: url(),
            },
            additionalProperties: false,
        },
    },
    links: {
        type: 'array', maxItems: 20, description: 'Shown on the record labelled "Agent: <label>".',
        items: { type: 'object', properties: { label: short(), url: url() }, required: ['label', 'url'], additionalProperties: false },
    },
    hosting: {
        type: 'object',
        properties: {
            weights_available: { type: 'boolean' }, api_available: { type: 'boolean' }, on_premise_friendly: { type: 'boolean' },
            providers: { type: 'array', items: short(), maxItems: 50 },
        },
        additionalProperties: false,
    },
};

// add_model takes the domains the app's pickers offer; the legacy "Vision" is for old records only.
const SELECTABLE_DOMAINS = DOMAINS.filter(d => d !== 'Vision');

const evidence = {
    evidence_url: url({ description: 'Where you checked these facts. Required, recorded as a link on the record.' }),
};

const readOnly = { readOnlyHint: true, openWorldHint: false };
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const mcpFields = {
    description: { type: 'string', maxLength: 4000 },
    version: str(60),
    website_url: url(),
    repository_url: url({ description: 'Source repository URL. Only fills a blank: an existing repository is identity.' }),
    license,
    tags: { type: 'array', items: short(), maxItems: 50, description: 'Added to existing tags.' },
    capabilities: { type: 'array', items: { type: 'string', enum: ['tools', 'resources', 'prompts', 'sampling', 'logging', 'completions'] }, maxItems: 10 },
    updated_at: isoDate('Date of the latest release, YYYY-MM-DD.'),
};

const skillFields = {
    description: { type: 'string', maxLength: 4000 },
    family: short(),
    triggers: { type: 'array', items: str(300), maxItems: 30, description: 'Example phrases that activate the skill.' },
    capabilities: { type: 'array', items: short(), maxItems: 50 },
    install_command: str(500),
    license,
    tags: { type: 'array', items: short(), maxItems: 50 },
    runtimes: { type: 'array', items: { type: 'string', enum: ['claude-code', 'claude-ai', 'codex', 'cursor', 'windsurf', 'roo', 'cline', 'goose', 'generic'] }, maxItems: 10 },
    updated_at: isoDate('Date of the latest release, YYYY-MM-DD.'),
};

const kind = { type: 'string', enum: ['model', 'mcp_server', 'skill'] };

// Same syntax as the search box of the app (src/utils/searchQuery.ts).
const QUERY_HELP = 'Words, all of which must match in any order, best match first. Also takes "quoted phrases" and filters. '
    + 'Every list: source: tag: license: is:favorite is:commercial. Models and servers: downloads:>1000. '
    + 'Models only: provider: domain: context:>=200k price:<1 (US dollars per 1M tokens, blended) size:<=32b is:open is:retiring has:tools has:reasoning has:structured. '
    + 'Put - before a filter to exclude. A record without a context, price or size never matches a filter on it.';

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
                query: { type: 'string', description: QUERY_HELP },
                domain: { type: 'string', enum: DOMAINS },
                provider: { type: 'string' },
                source: { type: 'string', description: 'Only records credited to this source key, for example "huggingface".' },
                license_type: { type: 'string', enum: ['OSI', 'Copyleft', 'Non-Commercial', 'Custom', 'Proprietary'] },
                commercial_use: { type: 'boolean' },
                min_downloads: { type: 'integer', minimum: 0 },
                sort: { type: 'string', enum: ['match', 'downloads', 'release_date', 'name'], description: 'Default: match (best text match first) when query has words, else downloads.' },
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
        description: 'Models missing key fields (provider, licence, parameters, context window, dates, tags, description), with the missing field names. A placeholder licence such as "Unknown" or "Open Weights" counts as missing. Use this to choose what to enrich.',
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
            properties: { query: { type: 'string', description: QUERY_HELP }, source: { type: 'string' }, ...paging },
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
                query: { type: 'string', description: QUERY_HELP },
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
        description: 'Add checked facts to an existing model. Single values fill blanks and replace stale values, except name and provider, which stay with the record (a blank provider is filled). Lists are added to. Fields the user edited by hand are kept and listed in kept_user_edits. Returns the fields that changed.',
        inputSchema: {
            type: 'object',
            properties: { id: { type: 'string' }, fields: { type: 'object', properties: modelFields, additionalProperties: false }, ...evidence },
            required: ['id', 'fields', 'evidence_url'],
        },
        annotations: write,
    },
    {
        name: 'add_model',
        title: 'Add model',
        description: 'Add a model the database does not have yet. If a matching model exists, the facts are merged into it instead. Returns the stored id.',
        inputSchema: {
            type: 'object',
            properties: { name: short(), ...modelFields, domain: { type: 'string', enum: SELECTABLE_DOMAINS }, ...evidence },
            required: ['name', 'domain', 'evidence_url'],
            additionalProperties: false,
        },
        annotations: write,
    },
    {
        name: 'compare_models',
        title: 'Compare models',
        description: 'Line up 2 to 6 models side by side: provider, size, context, licence, dates, hosting, prices and benchmarks.',
        inputSchema: {
            type: 'object',
            properties: { ids: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 6, description: 'Model ids from search_models.' } },
            required: ['ids'],
        },
        annotations: readOnly,
    },
    {
        name: 'enrich_mcp_server',
        title: 'Enrich MCP server',
        description: 'Add checked facts to an existing MCP server record. Same rules as enrich_model: hand edits kept, lists added to.',
        inputSchema: {
            type: 'object',
            properties: { id: { type: 'string' }, fields: { type: 'object', properties: mcpFields, additionalProperties: false }, ...evidence },
            required: ['id', 'fields', 'evidence_url'],
        },
        annotations: write,
    },
    {
        name: 'add_mcp_server',
        title: 'Add MCP server',
        description: 'Add an MCP server the directory does not have yet. If one with the same id, repository or package exists, the facts are merged into it.',
        inputSchema: {
            type: 'object',
            properties: { name: { type: 'string' }, ...mcpFields, ...evidence },
            required: ['name', 'description', 'evidence_url'],
            additionalProperties: false,
        },
        annotations: write,
    },
    {
        name: 'enrich_skill',
        title: 'Enrich skill',
        description: 'Add checked facts to an existing skill, plugin, rule or prompt record. Hand edits are kept.',
        inputSchema: {
            type: 'object',
            properties: { id: { type: 'string' }, fields: { type: 'object', properties: skillFields, additionalProperties: false }, ...evidence },
            required: ['id', 'fields', 'evidence_url'],
        },
        annotations: write,
    },
    {
        name: 'get_validation_queue',
        title: 'Records to validate',
        description: 'Records most worth checking, ranked by gaps, inconsistent facts, flags and how long since anyone validated them. Each row says what to check. Answer with submit_validation.',
        inputSchema: {
            type: 'object',
            properties: {
                kind: { ...kind, default: 'model' },
                reason: { type: 'string', enum: ['gaps', 'conflict', 'stale', 'flagged', 'never_validated'], description: 'Only records in the queue for this reason.' },
                stale_days: { type: 'integer', minimum: 1, maximum: 3650, default: 180, description: 'A validation older than this counts as stale.' },
                limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
                offset: { type: 'integer', minimum: 0, default: 0 },
            },
        },
        annotations: readOnly,
    },
    {
        name: 'submit_validation',
        title: 'Submit validation',
        description: 'Record that you checked a record against a primary source. confirmed: the facts are right. corrected: pass corrections in the shape of the matching enrich tool\'s fields. flagged: something is wrong you cannot fix (say what in notes); the user decides.',
        inputSchema: {
            type: 'object',
            properties: {
                kind,
                id: { type: 'string' },
                verdict: { type: 'string', enum: ['confirmed', 'corrected', 'flagged'] },
                corrections: { type: 'object', description: 'For corrected: the fields object of enrich_model, enrich_mcp_server or enrich_skill.' },
                notes: { type: 'string', maxLength: 2000 },
                ...evidence,
            },
            required: ['kind', 'id', 'verdict', 'evidence_url'],
        },
        annotations: write,
    },
    {
        // The review view's buttons call this. visibility ["app"] tells MCP Apps
        // hosts to hide it from the agent; protocol.js also refuses it unless the
        // user lets this connection approve in chat.
        name: 'review_change',
        title: 'Review a queued change',
        description: 'Approve or reject an agent change that is waiting for the user\'s review. For the review view\'s buttons only; it works only for connections the user lets approve in chat.',
        inputSchema: {
            type: 'object',
            properties: {
                review_id: { type: 'string', description: 'review_id from the queued result.' },
                decision: { type: 'string', enum: ['approve', 'reject', 'keep', 'remove'], description: 'approve or reject for an edit; keep or remove for a flag.' },
            },
            required: ['review_id', 'decision'],
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
        _meta: { ui: { visibility: ['app'] } },
    },
].map(tool => ({ ...tool, outputSchema: OUTPUT_SCHEMAS[tool.name] }));

/** Names of tools that change data; hidden from and refused to read-only connections. */
const WRITE_TOOLS = new Set(TOOLS.filter(tool => tool.annotations.readOnlyHint === false).map(tool => tool.name));

/** Tools only an MCP Apps view calls: listed only to clients that render views. */
const APP_ONLY_TOOLS = new Set(TOOLS.filter(tool => tool._meta?.ui?.visibility?.length === 1 && tool._meta.ui.visibility[0] === 'app').map(tool => tool.name));

/** Tools that apply the user's own review decision: run only for approve-in-chat connections. */
const APPROVE_TOOLS = new Set(['review_change']);

module.exports = { TOOLS, WRITE_TOOLS, APP_ONLY_TOOLS, APPROVE_TOOLS, DOMAINS };
