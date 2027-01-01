/**
 * Tool implementations for agents connected over MCP (Settings > Agent Access).
 *
 * The tool shapes are declared in electron/mcp/tools.js; the main process
 * forwards each call here over IPC because the data lives in the renderer.
 * Read tools are pure functions of the current lists. Write tools return the
 * next list (models, servers or skills) for the caller to store, and
 * submit_validation also returns the validation entry and any flag to raise.
 *
 * Results are kept compact: search tools (./agentSearch.ts) return pages of summary
 * rows, get_* tools the record without bookkeeping (./agentRecord.ts).
 */
import { Model, MCPServer, Skill } from '../../types';
import { commercialUseOf } from '../api/utils/license-utils';
import { capabilitiesOf } from '../../utils/modelCapabilities';
import { CONFIG_CLIENTS } from '../../utils/mcpConfig';
import { getSetupRequirement } from '../../utils/mcpDisplay';
import { isDeprecated, isInstallable, verifiedBy } from '../../utils/mcpStatus';
import { skillInstallCommand } from '../../utils/skillInstall';
import { addModel, enrichModel } from './agentWrites';
import { addMcpServer, enrichMcpServer, enrichSkill } from './agentEntityWrites';
import { MISSING_MODEL_FIELDS, missingModelFields } from '../../utils/missingFields';
import { installConfig } from './agentInstall';
import { agentRecord } from './agentRecord';
import { modelRow, OutputOptions } from './agentRows';
import { Args, bool, page, searchModels, searchServers, searchSkills, sourceKeys, str } from './agentSearch';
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

const MAX_COMPARE = 6;
const EMPTY_VALIDATIONS: ValidationMap = new Map();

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
    'search_mcp_servers', 'get_mcp_server', 'get_install_config', 'search_skills', 'get_skill',
    'enrich_model', 'add_model', 'enrich_mcp_server', 'add_mcp_server', 'enrich_skill',
    'get_validation_queue', 'submit_validation',
] as const;

export function runAgentTool(name: string, rawArgs: unknown, data: AgentData, options: CallOptions = {}): AgentToolResult {
    const args: Args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs as Args : {};
    const output = options.output ?? {};
    const validations = data.validations ?? EMPTY_VALIDATIONS;
    const full = bool(args, 'full') === true;
    switch (name) {
        case 'db_stats':
            return { value: dbStats(data) };
        case 'search_models':
            return { value: searchModels(data.models, args, output, id => lastValidated(validations, 'model', id)) };
        case 'get_model': {
            const model = getById(data.models, args, 'model', 'search_models');
            return { value: agentRecord(model, { missing: missingModelFields(model), last_validated: lastValidated(validations, 'model', model.id) }, full) };
        }
        case 'find_incomplete_models':
            return { value: findIncomplete(data.models, args, output, validations) };
        case 'compare_models':
            return { value: compareModels(data.models, args) };
        case 'search_mcp_servers':
            return { value: searchServers(data.servers, args, output) };
        case 'get_mcp_server': {
            const server = getById(data.servers, args, 'MCP server', 'search_mcp_servers');
            const facts = { installable: isInstallable(server), setup: getSetupRequirement(server), verified: verifiedBy(server), deprecated: isDeprecated(server) };
            return { value: agentRecord(server, { ...facts, last_validated: lastValidated(validations, 'mcp_server', server.id) }, full) };
        }
        case 'get_install_config': {
            const client = CONFIG_CLIENTS.find(known => known === args.client) ?? 'json';
            return { value: installConfig(getById(data.servers, args, 'MCP server', 'search_mcp_servers'), client) };
        }
        case 'search_skills':
            return { value: searchSkills(data.skills, args, output) };
        case 'get_skill': {
            const skill = getById(data.skills, args, 'skill', 'search_skills');
            return { value: agentRecord(skill, { install_command: skillInstallCommand(skill), last_validated: lastValidated(validations, 'skill', skill.id) }, full) };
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
