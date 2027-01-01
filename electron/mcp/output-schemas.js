/**
 * outputSchema for every tool (MCP 2025-06-18 and later). When a tool declares
 * one, its structuredContent must conform, so these mirror exactly what the
 * renderer returns (src/services/mcp/agentTools.ts and friends). A test runs
 * real tool results through these schemas.
 *
 * Invariants:
 * - Root type is always "object" (older clients reject anything else).
 * - Records are open (no additionalProperties: false): a record can carry
 *   fields from newer sources, and an over-strict schema would make clients
 *   reject a good result.
 * - Fields a user can switch off in Settings > Agent Access > Output are
 *   optional; id and name never are.
 */

const nullable = (type) => ({ type: [type, 'null'] });
const strList = { type: 'array', items: { type: 'string' } };
const counts = { type: 'object', additionalProperties: { type: 'integer' } };
const lastValidated = {
    type: ['object', 'null'],
    properties: { at: { type: 'string' }, verdict: { type: 'string', enum: ['confirmed', 'corrected', 'flagged'] } },
    required: ['at', 'verdict'],
};
const licenceSummary = {
    type: ['object', 'null'],
    // commercial_use is null when the licence is not known.
    properties: { name: { type: 'string' }, type: { type: 'string' }, commercial_use: nullable('boolean') },
};

const modelRow = {
    type: 'object',
    properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        provider: nullable('string'),
        domain: { type: 'string' },
        parameters: nullable('string'),
        context_window: nullable('string'),
        // US dollars per 1M tokens. null when no source gives a token price.
        price_usd_per_1m: { type: ['object', 'null'], properties: { input: nullable('number'), output: nullable('number') } },
        capabilities: strList,
        license: licenceSummary,
        downloads: nullable('number'),
        release_date: nullable('string'),
        retires: nullable('string'),
        source: { type: 'string' },
        url: nullable('string'),
        description: nullable('string'),
        tags: strList,
        last_validated: lastValidated,
        missing: strList,
    },
    required: ['id', 'name'],
};

const serverRow = {
    type: 'object',
    properties: {
        id: { type: 'string' }, name: { type: 'string' }, description: nullable('string'), version: nullable('string'),
        downloads: nullable('number'), source: { type: 'string' }, repository: nullable('string'),
        runs: { type: 'string', enum: ['local', 'remote', 'unknown'] }, runtime: nullable('string'),
        setup: { type: 'string', enum: ['none', 'optional', 'required', 'unknown'] }, verified: strList, deprecated: { type: 'boolean' },
        license: nullable('string'), tags: strList,
    },
    required: ['id', 'name'],
};

const skillRow = {
    type: 'object',
    properties: {
        id: { type: 'string' }, name: { type: 'string' }, type: { type: 'string' }, origin: { type: 'string' },
        description: nullable('string'), source: { type: 'string' }, install_command: nullable('string'), updated_at: nullable('string'),
        license: nullable('string'), tags: strList,
    },
    required: ['id', 'name'],
};

const paged = (row) => ({
    type: 'object',
    properties: {
        total: { type: 'integer' }, offset: { type: 'integer' }, limit: { type: 'integer' },
        items: { type: 'array', items: row },
        // Filters in the query that were not applied.
        notes: strList,
    },
    required: ['total', 'offset', 'limit', 'items'],
});

const record = (extra = {}) => ({
    type: 'object',
    properties: { id: { type: 'string' }, name: { type: 'string' }, source: { type: 'string' }, last_validated: lastValidated, shortened: counts, note: { type: 'string' }, ...extra },
    required: ['id', 'name'],
});

/** Fields present when "Queue for my review" is on and the write was queued. */
const queued = {
    status: { type: 'string' },
    review_id: { type: 'string' },
    would_change: strList,
    note: { type: 'string' },
    // What the review view (views/review-change.html) shows.
    review: {
        type: 'object',
        properties: {
            type: { type: 'string', enum: ['edit', 'flag'] },
            kind: { type: 'string' },
            record_name: { type: 'string' },
            client: nullable('string'),
            evidence_url: { type: 'string' },
            reason: nullable('string'),
            is_new: { type: 'boolean' },
            changes: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: { field: { type: 'string' }, before: { type: 'string' }, after: { type: 'string' } },
                    required: ['field', 'before', 'after'],
                },
            },
            approve_in_chat: { type: 'boolean' },
        },
        required: ['type', 'kind', 'record_name', 'changes', 'approve_in_chat'],
    },
};

const enrichResult = {
    type: 'object',
    properties: { id: { type: 'string' }, changed: strList, kept_user_edits: strList, ...queued },
    required: ['id'],
};

const addResult = {
    type: 'object',
    properties: { id: { type: 'string' }, ...queued },
    required: ['id', 'status'],
};

const OUTPUT_SCHEMAS = {
    db_stats: {
        type: 'object',
        properties: {
            models: { type: 'integer' }, mcp_servers: { type: 'integer' }, skills: { type: 'integer' },
            models_with_gaps: { type: 'integer' }, validated_records: { type: 'integer' },
            top_domains: counts, top_providers: counts, top_model_sources: counts, top_mcp_sources: counts, skill_types: counts,
        },
        required: ['models', 'mcp_servers', 'skills', 'models_with_gaps'],
    },
    search_models: paged(modelRow),
    find_incomplete_models: paged(modelRow),
    get_model: record({ domain: { type: 'string' }, missing: strList }),
    compare_models: {
        type: 'object',
        properties: {
            fields: strList,
            models: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        id: { type: 'string' }, name: { type: 'string' }, provider: nullable('string'), domain: { type: 'string' },
                        parameters: nullable('string'), context_window: nullable('string'), license: licenceSummary,
                        max_output: nullable('number'), capabilities: strList, knowledge_cutoff: nullable('string'),
                        retirements: { type: 'array', items: { type: 'object', properties: { host: { type: 'string' }, date: { type: 'string' } }, required: ['host', 'date'] } },
                        release_date: nullable('string'), downloads: nullable('number'),
                        hosting: { type: ['object', 'null'] },
                        pricing: { type: 'array', items: { type: 'object' } },
                        benchmarks: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
                    },
                    required: ['id', 'name'],
                },
            },
        },
        required: ['fields', 'models'],
    },
    search_mcp_servers: paged(serverRow),
    get_mcp_server: record({ installable: { type: 'boolean' }, setup: { type: 'string' }, verified: strList, deprecated: { type: 'boolean' } }),
    get_install_config: {
        type: 'object',
        properties: {
            id: { type: 'string' }, name: { type: 'string' }, client: { type: 'string', enum: ['claude-code', 'json', 'vscode'] },
            options: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        label: { type: 'string' }, format: { type: 'string', enum: ['json', 'command'] }, config: { type: 'string' },
                        run_command: nullable('string'), run_first: { type: 'string' }, fill_in: strList, optional_settings: strList,
                    },
                    required: ['label', 'format', 'config', 'fill_in'],
                },
            },
            downloads: { type: 'array', items: { type: 'object', properties: { url: { type: 'string' }, sha256: nullable('string') }, required: ['url'] } },
            notes: strList,
        },
        required: ['id', 'client', 'options', 'notes'],
    },
    search_skills: paged(skillRow),
    get_skill: record({ type: { type: 'string' } }),
    enrich_model: enrichResult,
    add_model: addResult,
    enrich_mcp_server: enrichResult,
    add_mcp_server: addResult,
    enrich_skill: enrichResult,
    get_validation_queue: {
        type: 'object',
        properties: {
            kind: { type: 'string', enum: ['model', 'mcp_server', 'skill'] },
            reason: nullable('string'), stale_days: { type: 'integer' },
            total: { type: 'integer' }, offset: { type: 'integer' }, limit: { type: 'integer' },
            items: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        kind: { type: 'string' }, id: { type: 'string' }, name: { type: 'string' }, url: nullable('string'), score: { type: 'number' },
                        reasons: strList, checks: strList, last_validated: lastValidated,
                    },
                    required: ['kind', 'id', 'name', 'reasons', 'checks'],
                },
            },
            how_to_submit: { type: 'string' },
        },
        required: ['kind', 'total', 'items'],
    },
    submit_validation: {
        type: 'object',
        properties: {
            kind: { type: 'string' }, id: { type: 'string' },
            verdict: { type: 'string', enum: ['confirmed', 'corrected', 'flagged'] },
            recorded_at: { type: 'string' }, changed: strList, ...queued,
        },
        required: ['kind', 'id', 'verdict'],
    },
    review_change: {
        type: 'object',
        properties: {
            review_id: { type: 'string' },
            id: { type: 'string' },
            status: { type: 'string', enum: ['approved', 'rejected', 'kept', 'removed'] },
        },
        required: ['review_id', 'id', 'status'],
    },
};

/** Model row fields a user can pick in Settings > Agent Access > Output (id and name always stay). */
const OUTPUT_FIELDS = Object.keys(modelRow.properties).filter(key => !['id', 'name', 'missing'].includes(key));

module.exports = { OUTPUT_SCHEMAS, OUTPUT_FIELDS };
