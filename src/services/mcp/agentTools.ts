/**
 * Tool implementations for agents connected over MCP (Settings > Agent Access).
 *
 * The tool shapes are declared in electron/mcp/tools.js; the main process
 * forwards each call here over IPC because the data lives in the renderer.
 * Read tools are pure functions of the current lists. Write tools
 * (./agentWrites.ts) return the next models list for the caller to store.
 *
 * Results are kept compact: search tools return summary rows, get_* tools the
 * full record. Paging is capped at MAX_LIMIT so one call cannot dump the whole
 * database into an agent's context.
 */
import { Model, MCPServer, Skill } from '../../types';
import { matchesMCP, matchesModel, matchesSkill } from '../../utils/searchMatch';
import { addModel, enrichModel } from './agentWrites';

export interface AgentData {
    models: Model[];
    servers: MCPServer[];
    skills: Skill[];
}

export interface AgentToolResult {
    value: unknown;
    /** Present only when the tool changed the models list. */
    nextModels?: Model[];
}

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 200;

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

/** Field names a model is missing, using the same rules as the app's "incomplete" check. */
export function missingModelFields(model: Model): string[] {
    const missing: string[] = [];
    if (!model.provider) missing.push('provider');
    if (!model.description) missing.push('description');
    if (!model.license?.name || model.license.name === 'Unknown') missing.push('license');
    if (!model.parameters && (model.domain === 'LLM' || model.domain === 'ImageGen')) missing.push('parameters');
    if (!model.context_window && model.domain === 'LLM') missing.push('context_window');
    if (!model.release_date && !model.updated_at) missing.push('release_date');
    if (!model.tags || model.tags.length === 0) missing.push('tags');
    return missing;
}

function modelRow(m: Model) {
    return {
        id: m.id,
        name: m.name,
        provider: m.provider ?? null,
        domain: m.domain,
        parameters: m.parameters ?? null,
        context_window: m.context_window ?? null,
        license: m.license ? { name: m.license.name, type: m.license.type, commercial_use: m.license.commercial_use } : null,
        downloads: m.downloads ?? null,
        release_date: m.release_date ?? null,
        source: m.source,
        url: m.url ?? null,
    };
}

function serverRow(s: MCPServer) {
    return { id: s.id, name: s.name, description: s.description ?? null, version: s.version ?? null, downloads: s.downloads ?? null, source: s.source, repository: s.repository?.url ?? null };
}

function skillRow(s: Skill) {
    return { id: s.id, name: s.name, type: s.type, origin: s.origin, description: s.description ?? null, source: s.source };
}

function topCounts(values: (string | null | undefined)[], n = 10) {
    const counts = new Map<string, number>();
    values.forEach(v => { if (v) counts.set(v, (counts.get(v) || 0) + 1); });
    return Object.fromEntries([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n));
}

function dbStats({ models, servers, skills }: AgentData) {
    return {
        models: models.length,
        mcp_servers: servers.length,
        skills: skills.length,
        models_with_gaps: models.filter(m => missingModelFields(m).length > 0).length,
        top_domains: topCounts(models.map(m => m.domain)),
        top_providers: topCounts(models.map(m => m.provider)),
        top_model_sources: topCounts(models.flatMap(m => sourceKeys(m.source))),
        top_mcp_sources: topCounts(servers.flatMap(s => sourceKeys(s.source))),
        skill_types: topCounts(skills.map(s => s.type)),
    };
}

function searchModels(models: Model[], args: Args) {
    const query = str(args, 'query') ?? '';
    const domain = str(args, 'domain');
    const provider = str(args, 'provider')?.toLowerCase();
    const source = str(args, 'source');
    const licenseType = str(args, 'license_type');
    const commercial = bool(args, 'commercial_use');
    const minDownloads = num(args, 'min_downloads');
    const sort = str(args, 'sort') ?? 'downloads';

    const hits = models.filter(m =>
        matchesModel(m, query)
        && (!domain || m.domain === domain)
        && (!provider || (m.provider || '').toLowerCase().includes(provider))
        && hasSource(m, source)
        && (!licenseType || m.license?.type === licenseType)
        && (commercial === undefined || m.license?.commercial_use === commercial)
        && (minDownloads === undefined || (m.downloads ?? 0) >= minDownloads));

    const sorted = hits.slice().sort((a, b) => {
        if (sort === 'name') return a.name.localeCompare(b.name);
        if (sort === 'release_date') return (b.release_date || '').localeCompare(a.release_date || '');
        return (b.downloads ?? 0) - (a.downloads ?? 0);
    });
    const result = page(sorted, args);
    return { ...result, items: result.items.map(modelRow) };
}

function findIncomplete(models: Model[], args: Args) {
    const field = str(args, 'field');
    const domain = str(args, 'domain');
    const rows = models
        .filter(m => !domain || m.domain === domain)
        .map(m => ({ model: m, missing: missingModelFields(m) }))
        .filter(({ missing }) => (field ? missing.includes(field) : missing.length > 0))
        // Popular models first: enriching them helps the most people.
        .sort((a, b) => (b.model.downloads ?? 0) - (a.model.downloads ?? 0));
    const result = page(rows, args);
    return { ...result, items: result.items.map(({ model, missing }) => ({ ...modelRow(model), missing })) };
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

export const AGENT_TOOL_NAMES = [
    'db_stats', 'search_models', 'get_model', 'find_incomplete_models',
    'search_mcp_servers', 'get_mcp_server', 'search_skills', 'get_skill',
    'enrich_model', 'add_model',
] as const;

export function runAgentTool(name: string, rawArgs: unknown, data: AgentData): AgentToolResult {
    const args: Args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs as Args : {};
    switch (name) {
        case 'db_stats':
            return { value: dbStats(data) };
        case 'search_models':
            return { value: searchModels(data.models, args) };
        case 'get_model': {
            const model = getById(data.models, args, 'model', 'search_models');
            return { value: { ...model, missing: missingModelFields(model) } };
        }
        case 'find_incomplete_models':
            return { value: findIncomplete(data.models, args) };
        case 'search_mcp_servers': {
            const query = str(args, 'query') ?? '';
            const source = str(args, 'source');
            const hits = data.servers
                .filter(s => matchesMCP(s, query) && hasSource(s, source))
                .sort((a, b) => (b.downloads ?? 0) - (a.downloads ?? 0));
            const result = page(hits, args);
            return { value: { ...result, items: result.items.map(serverRow) } };
        }
        case 'get_mcp_server':
            return { value: getById(data.servers, args, 'MCP server', 'search_mcp_servers') };
        case 'search_skills': {
            const query = str(args, 'query') ?? '';
            const type = str(args, 'type');
            const hits = data.skills.filter(s => matchesSkill(s, query) && (!type || s.type === type));
            const result = page(hits, args);
            return { value: { ...result, items: result.items.map(skillRow) } };
        }
        case 'get_skill':
            return { value: getById(data.skills, args, 'skill', 'search_skills') };
        case 'enrich_model': {
            const outcome = enrichModel(data.models, args);
            return { value: outcome.value, nextModels: outcome.models === data.models ? undefined : outcome.models };
        }
        case 'add_model': {
            const outcome = addModel(data.models, args);
            return { value: outcome.value, nextModels: outcome.models };
        }
        default:
            throw new Error(`Unknown tool: ${name}`);
    }
}
