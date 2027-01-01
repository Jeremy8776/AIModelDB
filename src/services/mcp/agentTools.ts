/**
 * Tool implementations for agents connected over MCP (Settings > Agent Access).
 *
 * The tool shapes are declared in electron/mcp/tools.js; the main process
 * forwards each call here over IPC because the data lives in the renderer.
 * Read tools are pure functions of the current lists. Write tools return the
 * next list (models, servers or skills) for the caller to store, and
 * submit_validation also returns the validation entry and any flag to raise.
 *
 * Results are kept compact: search tools return summary rows, get_* tools the
 * full record. Paging is capped at MAX_LIMIT so one call cannot dump the whole
 * database into an agent's context.
 */
import { EntityType, Model, MCPServer, Skill } from '../../types';
import { commercialUseOf } from '../api/utils/license-utils';
import { capabilitiesOf } from '../../utils/modelCapabilities';
import { compileSearch, searchRecords, sortByMatch } from '../../utils/searchMatch';
import { SEARCH_OPERATORS } from '../../utils/searchQuery';
import { addModel, enrichModel } from './agentWrites';
import { addMcpServer, enrichMcpServer, enrichSkill } from './agentEntityWrites';
import { MISSING_MODEL_FIELDS, missingModelFields } from '../../utils/missingFields';
import { modelRow, OutputOptions, serverRow, skillRow } from './agentRows';
import {
    buildValidationEntry, findRecordName, getValidationQueue, parseSubmitValidation,
    RecordKind, ValidationEntry, validationKey, ValidationMap,
} from './agentValidation';
import { listResources, readResource } from './agentResources';


export interface AgentData {
    models: Model[];
    servers: MCPServer[];
    skills: Skill[];
    validations?: ValidationMap;
}

export interface AgentFlag {
    kind: RecordKind;
    id: string;
    name: string;
    reason: string;
    evidence_url: string;
}

export interface AgentToolResult {
    value: unknown;
    /** Present only when the tool changed that list. */
    nextModels?: Model[];
    nextServers?: MCPServer[];
    nextSkills?: Skill[];
    /** submit_validation: the entry to store. */
    validation?: ValidationEntry;
    /** submit_validation with verdict flagged: the flag to raise in the app. */
    flag?: AgentFlag;
}

export interface CallOptions {
    output?: OutputOptions;
    /** Name of the connected client, recorded on validations. */
    client?: string;
}

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 200;
const MAX_COMPARE = 6;
const EMPTY_VALIDATIONS: ValidationMap = new Map();

type Args = Record<string, unknown>;

const str = (args: Args, key: string): string | undefined => {
    const value = args[key];
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
};
const num = (args: Args, key: string): number | undefined => {
    const value = args[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
};
const bool = (args: Args, key: string): boolean | undefined => {
    const value = args[key];
    return typeof value === 'boolean' ? value : undefined;
};

function page<T>(items: T[], args: Args) {
    const limit = Math.min(Math.max(Math.floor(num(args, 'limit') ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
    const offset = Math.max(Math.floor(num(args, 'offset') ?? 0), 0);
    return { total: items.length, offset, limit, items: items.slice(offset, offset + limit) };
}

const sourceKeys = (source: string | undefined) => (source || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const hasSource = (record: { source: string }, wanted?: string) => !wanted || sourceKeys(record.source).includes(wanted.toLowerCase());

function lastValidated(validations: ValidationMap, kind: RecordKind, id: string) {
    const entry = validations.get(validationKey(kind, id));
    return entry ? { at: entry.at, verdict: entry.verdict } : null;
}

function topCounts(values: (string | null | undefined)[], n = 10) {
    const counts = new Map<string, number>();
    values.forEach(v => { if (v) counts.set(v, (counts.get(v) || 0) + 1); });
    return Object.fromEntries([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n));
}

function dbStats({ models, servers, skills, validations = EMPTY_VALIDATIONS }: AgentData) {
    return {
        models: models.length,
        mcp_servers: servers.length,
        skills: skills.length,
        models_with_gaps: models.filter(m => missingModelFields(m).length > 0).length,
        validated_records: validations.size,
        top_domains: topCounts(models.map(m => m.domain)),
        top_providers: topCounts(models.map(m => m.provider)),
        top_model_sources: topCounts(models.flatMap(m => sourceKeys(m.source))),
        top_mcp_sources: topCounts(servers.flatMap(s => sourceKeys(s.source))),
        skill_types: topCounts(skills.map(s => s.type)),
    };
}

/** Filters in the query that were not applied, so an agent does not take the answer for a filtered one. */
function queryNotes(kind: EntityType, query: string): { notes?: string[] } {
    const notes = compileSearch(kind, query).issues.map(issue => (issue.kind === 'unknown'
        ? `"${issue.text}" was searched as plain text: there is no "${issue.operator}:" filter. Filters: ${SEARCH_OPERATORS.map(o => `${o}:`).join(' ')}`
        : `"${issue.text}" was ignored: its value could not be read.`));
    return notes.length > 0 ? { notes } : {};
}

function searchModels(data: AgentData, args: Args, options: OutputOptions) {
    const validations = data.validations ?? EMPTY_VALIDATIONS;
    const query = str(args, 'query') ?? '';
    const domain = str(args, 'domain');
    const provider = str(args, 'provider')?.toLowerCase();
    const source = str(args, 'source');
    const licenseType = str(args, 'license_type');
    const commercial = bool(args, 'commercial_use');
    const minDownloads = num(args, 'min_downloads');
    const sort = str(args, 'sort') ?? (compileSearch('models', query).ranked ? 'match' : 'downloads');

    const hits = searchRecords('models', data.models, query).filter(m =>
        (!domain || m.domain === domain)
        && (!provider || (m.provider || '').toLowerCase().includes(provider))
        && hasSource(m, source)
        && (!licenseType || m.license?.type === licenseType)
        && (commercial === undefined || commercialUseOf(m.license) === commercial)
        && (minDownloads === undefined || (m.downloads ?? 0) >= minDownloads));

    const sorted = sort === 'match' ? sortByMatch('models', hits, query) : hits.slice().sort((a, b) => {
        if (sort === 'name') return a.name.localeCompare(b.name);
        if (sort === 'release_date') return (b.release_date || '').localeCompare(a.release_date || '');
        return (b.downloads ?? 0) - (a.downloads ?? 0);
    });
    const result = page(sorted, args);
    return { ...result, items: result.items.map(m => modelRow(m, options, lastValidated(validations, 'model', m.id))), ...queryNotes('models', query) };
}

function findIncomplete(models: Model[], args: Args, options: OutputOptions, validations: ValidationMap) {
    const field = str(args, 'field');
    const domain = str(args, 'domain');
    if (field && !(MISSING_MODEL_FIELDS as readonly string[]).includes(field)) {
        throw new Error(`Unknown field "${field}". Use one of: ${MISSING_MODEL_FIELDS.join(', ')}.`);
    }
    const rows = models
        .filter(m => !domain || m.domain === domain)
        .map(m => ({ model: m, missing: missingModelFields(m) }))
        .filter(({ missing }) => (field ? missing.some(name => name === field) : missing.length > 0))
        // Popular models first: enriching them helps the most people.
        .sort((a, b) => (b.model.downloads ?? 0) - (a.model.downloads ?? 0));
    const result = page(rows, args);
    return {
        ...result,
        items: result.items.map(({ model, missing }) => ({ ...modelRow(model, options, lastValidated(validations, 'model', model.id)), missing })),
    };
}

function requireId(args: Args): string {
    const id = str(args, 'id');
    if (!id) throw new Error('Missing id.');
    return id;
}

function getById<T extends { id: string }>(items: T[], args: Args, kind: string, searchTool: string): T {
    const id = requireId(args);
    const found = items.find(item => item.id === id);
    if (!found) throw new Error(`No ${kind} with id "${id}". Use ${searchTool} to find the id.`);
    return found;
}

/** Fields compare_models lines up, in display order. */
const COMPARE_FIELDS = ['provider', 'domain', 'parameters', 'context_window', 'max_output', 'capabilities', 'knowledge_cutoff', 'retirements', 'license', 'release_date', 'downloads', 'hosting', 'pricing', 'benchmarks'] as const;

function compareModels(models: Model[], args: Args) {
    const ids = Array.isArray(args.ids) ? args.ids.filter((id): id is string => typeof id === 'string') : [];
    if (ids.length < 2 || ids.length > MAX_COMPARE) throw new Error(`Pass 2 to ${MAX_COMPARE} model ids in ids.`);
    const found = ids.map(id => {
        const model = models.find(m => m.id === id);
        if (!model) throw new Error(`No model with id "${id}". Use search_models to find the id.`);
        return model;
    });
    return {
        fields: [...COMPARE_FIELDS],
        models: found.map(m => ({
            id: m.id,
            name: m.name,
            provider: m.provider ?? null,
            domain: m.domain,
            parameters: m.parameters ?? null,
            context_window: m.context_window ?? null,
            max_output: m.max_output ?? null,
            capabilities: capabilitiesOf(m), // what a source confirms; a missing one is not known, not absent
            knowledge_cutoff: m.knowledge_cutoff ?? null,
            retirements: (m.retirements ?? []).filter(entry => entry.date),
            license: m.license ? { name: m.license.name, type: m.license.type, commercial_use: commercialUseOf(m.license) } : null,
            release_date: m.release_date ?? null,
            downloads: m.downloads ?? null,
            hosting: m.hosting ? { weights_available: m.hosting.weights_available, api_available: m.hosting.api_available } : null,
            pricing: (m.pricing ?? []).slice(0, 3).map(p => ({ unit: p.unit ?? null, input: p.input ?? null, output: p.output ?? null, cache_read: p.cacheRead ?? null, cache_write: p.cacheWrite ?? null, flat: p.flat ?? null, currency: p.currency ?? null })),
            benchmarks: (m.benchmarks ?? []).slice(0, 8).map(b => ({ name: b.name, score: b.score ?? null })),
        })),
    };
}

function runEnrich(kind: RecordKind, data: AgentData, args: unknown): AgentToolResult {
    if (kind === 'model') {
        const outcome = enrichModel(data.models, args);
        return { value: outcome.value, nextModels: outcome.models === data.models ? undefined : outcome.models };
    }
    if (kind === 'mcp_server') {
        const outcome = enrichMcpServer(data.servers, args);
        return { value: outcome.value, nextServers: outcome.items === data.servers ? undefined : outcome.items };
    }
    const outcome = enrichSkill(data.skills, args);
    return { value: outcome.value, nextSkills: outcome.items === data.skills ? undefined : outcome.items };
}

function submitValidation(data: AgentData, args: unknown, client?: string): AgentToolResult {
    const input = parseSubmitValidation(args);
    const name = findRecordName(data, input.kind, input.id);
    const validation = buildValidationEntry(input, name, client);
    const base = { kind: input.kind, id: input.id, verdict: input.verdict, recorded_at: validation.at };

    if (input.verdict === 'corrected') {
        const enrich = runEnrich(input.kind, data, { id: input.id, fields: input.corrections, evidence_url: input.evidence_url });
        // Keep kept_user_edits and the note, so a correction the user's edits refused does not read as "nothing to correct".
        const value = enrich.value as Record<string, unknown>;
        return { ...enrich, value: { ...value, ...base, changed: value.changed ?? [] }, validation };
    }
    if (input.verdict === 'flagged') {
        const flag: AgentFlag = { kind: input.kind, id: input.id, name, reason: input.notes ?? '', evidence_url: input.evidence_url };
        return { value: { ...base, changed: [], note: 'Flagged for the user to review in the app.' }, validation, flag };
    }
    return { value: { ...base, changed: [] }, validation };
}

export const AGENT_TOOL_NAMES = [
    'db_stats', 'search_models', 'get_model', 'find_incomplete_models', 'compare_models',
    'search_mcp_servers', 'get_mcp_server', 'search_skills', 'get_skill',
    'enrich_model', 'add_model', 'enrich_mcp_server', 'add_mcp_server', 'enrich_skill',
    'get_validation_queue', 'submit_validation',
] as const;

export function runAgentTool(name: string, rawArgs: unknown, data: AgentData, options: CallOptions = {}): AgentToolResult {
    const args: Args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs as Args : {};
    const output = options.output ?? {};
    const validations = data.validations ?? EMPTY_VALIDATIONS;
    switch (name) {
        case 'db_stats':
            return { value: dbStats(data) };
        case 'search_models':
            return { value: searchModels(data, args, output) };
        case 'get_model': {
            const model = getById(data.models, args, 'model', 'search_models');
            return { value: { ...model, missing: missingModelFields(model), last_validated: lastValidated(validations, 'model', model.id) } };
        }
        case 'find_incomplete_models':
            return { value: findIncomplete(data.models, args, output, validations) };
        case 'compare_models':
            return { value: compareModels(data.models, args) };
        case 'search_mcp_servers': {
            const query = str(args, 'query') ?? '';
            const source = str(args, 'source');
            const hits = searchRecords('mcp', data.servers, query).filter(s => hasSource(s, source));
            // Without words every record scores the same, and the most downloaded come first.
            const result = page(sortByMatch('mcp', hits, query), args);
            return { value: { ...result, items: result.items.map(s => serverRow(s, output)), ...queryNotes('mcp', query) } };
        }
        case 'get_mcp_server': {
            const server = getById(data.servers, args, 'MCP server', 'search_mcp_servers');
            return { value: { ...server, last_validated: lastValidated(validations, 'mcp_server', server.id) } };
        }
        case 'search_skills': {
            const query = str(args, 'query') ?? '';
            const type = str(args, 'type');
            const hits = searchRecords('skills', data.skills, query).filter(s => !type || s.type === type);
            const result = page(sortByMatch('skills', hits, query), args);
            return { value: { ...result, items: result.items.map(s => skillRow(s, output)), ...queryNotes('skills', query) } };
        }
        case 'get_skill': {
            const skill = getById(data.skills, args, 'skill', 'search_skills');
            return { value: { ...skill, last_validated: lastValidated(validations, 'skill', skill.id) } };
        }
        case 'enrich_model':
            return runEnrich('model', data, args);
        case 'add_model': {
            const outcome = addModel(data.models, args);
            return { value: outcome.value, nextModels: outcome.models };
        }
        case 'enrich_mcp_server':
            return runEnrich('mcp_server', data, args);
        case 'add_mcp_server': {
            const outcome = addMcpServer(data.servers, args);
            return { value: outcome.value, nextServers: outcome.items };
        }
        case 'enrich_skill':
            return runEnrich('skill', data, args);
        case 'get_validation_queue':
            return { value: getValidationQueue({ ...data, validations }, args) };
        case 'submit_validation':
            return submitValidation({ ...data, validations }, args, options.client);
        // Internal requests from the main process for resources/list and resources/read.
        case '_resources_list':
            return { value: listResources(data, args) };
        case '_resource_read':
            return { value: readResource({ ...data, validations }, args) };
        default:
            throw new Error(`Unknown tool: ${name}`);
    }
}
