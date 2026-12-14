/**
 * Write tools for MCP servers and skills: enrich_mcp_server, add_mcp_server,
 * enrich_skill.
 *
 * Same rules as the model writes in ./agentWrites.ts:
 * - every argument is parsed with zod first (agent input is untrusted);
 * - the facts go through the sync merge (mergeMCPRecords / appendMCPServers /
 *   mergeSkillRecords), so fields in editedFields are never replaced, lists are
 *   added to, and the record credits the source "mcp-agent";
 * - the evidence URL is required. MCP server and skill records have no links
 *   list, so the URL is kept under _meta["mcp-agent"].evidence (last 10).
 */
import { z } from 'zod';
import { MCPServer, Skill } from '../../types';
import { appendMCPServers, matchMCPIndex, mergeMCPRecords, mergeSkillRecords } from '../../utils/entityMerge';
import { AGENT_SOURCE, comparable, httpUrl, LicenseInput, parseArgs, shortText, toLicense, WriteOutcome } from './agentWrites';

const MAX_EVIDENCE = 10;

const tagList = z.array(shortText).max(50);

export const McpFieldsInput = z.object({
    description: z.string().trim().min(1).max(4000).optional(),
    version: z.string().trim().min(1).max(60).optional(),
    website_url: httpUrl.optional(),
    repository_url: httpUrl.optional(),
    license: LicenseInput.optional(),
    tags: tagList.optional(),
    capabilities: z.array(z.enum(['tools', 'resources', 'prompts', 'sampling', 'logging', 'completions'])).max(10).optional(),
    updated_at: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Use an ISO date').optional(),
}).strict();

export const SkillFieldsInput = z.object({
    description: z.string().trim().min(1).max(4000).optional(),
    family: shortText.optional(),
    triggers: z.array(z.string().trim().min(1).max(300)).max(30).optional(),
    capabilities: tagList.optional(),
    install_command: z.string().trim().min(1).max(500).optional(),
    license: LicenseInput.optional(),
    tags: tagList.optional(),
    runtimes: z.array(z.enum(['claude-code', 'claude-ai', 'codex', 'cursor', 'windsurf', 'roo', 'cline', 'goose', 'generic'])).max(10).optional(),
    updated_at: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Use an ISO date').optional(),
}).strict();

const EnrichMcpInput = z.object({ id: z.string().min(1), fields: McpFieldsInput, evidence_url: httpUrl });
const EnrichSkillInput = z.object({ id: z.string().min(1), fields: SkillFieldsInput, evidence_url: httpUrl });
const AddMcpInput = McpFieldsInput.extend({
    name: shortText,
    description: z.string().trim().min(1).max(4000),
    evidence_url: httpUrl,
}).strict();

type McpFields = z.infer<typeof McpFieldsInput>;
type SkillFields = z.infer<typeof SkillFieldsInput>;

/** Input field name -> record field name, where they differ (editedFields uses record names). */
const MCP_FIELD_MAP: Record<string, keyof MCPServer> = { website_url: 'websiteUrl', repository_url: 'repository', updated_at: 'updatedAt' };
const SKILL_FIELD_MAP: Record<string, keyof Skill> = { runtimes: 'requires' };

function agentMeta(existing: Record<string, unknown> | undefined, evidenceUrl: string): Record<string, unknown> {
    const previous = existing?.[AGENT_SOURCE] as { evidence?: unknown } | undefined;
    const prior = Array.isArray(previous?.evidence) ? previous.evidence.filter((u): u is string => typeof u === 'string') : [];
    const evidence = [...prior.filter(u => u !== evidenceUrl), evidenceUrl].slice(-MAX_EVIDENCE);
    return { [AGENT_SOURCE]: { evidence, last_enriched_at: new Date().toISOString() } };
}

function mcpRecord(base: MCPServer, fields: McpFields, evidenceUrl: string): MCPServer {
    return {
        id: base.id,
        name: base.name,
        source: AGENT_SOURCE,
        description: fields.description ?? null,
        version: fields.version ?? null,
        websiteUrl: fields.website_url ?? null,
        repository: fields.repository_url ? { url: fields.repository_url, source: 'github' } : null,
        updatedAt: fields.updated_at ?? null,
        license: fields.license ? toLicense(fields.license) : undefined,
        tags: fields.tags ?? [],
        capabilities: fields.capabilities,
        editedFields: [],
        _meta: agentMeta(base._meta, evidenceUrl),
    };
}

function skillRecord(base: Skill, fields: SkillFields, evidenceUrl: string): Skill {
    return {
        id: base.id,
        name: base.name,
        type: base.type,
        origin: base.origin,
        redistributable: base.redistributable,
        source: AGENT_SOURCE,
        description: fields.description ?? null,
        family: fields.family ?? null,
        triggers: fields.triggers,
        capabilities: fields.capabilities,
        install_command: fields.install_command ?? null,
        license: fields.license ? toLicense(fields.license) : undefined,
        tags: fields.tags ?? [],
        requires: fields.runtimes ? { runtimes: fields.runtimes } : undefined,
        updated_at: fields.updated_at ?? null,
        editedFields: [],
        _meta: agentMeta(base._meta, evidenceUrl),
    };
}

const MCP_COMPARED: (keyof MCPServer)[] = ['description', 'version', 'websiteUrl', 'repository', 'updatedAt', 'license', 'tags', 'capabilities'];
const SKILL_COMPARED: (keyof Skill)[] = ['description', 'family', 'triggers', 'capabilities', 'install_command', 'license', 'tags', 'requires', 'updated_at'];

function diff<T>(before: T, after: T, keys: (keyof T)[]): string[] {
    return keys.filter(key => comparable(before[key]) !== comparable(after[key])).map(String);
}

function keptEdits(fields: object, editedFields: string[] | undefined, map: Record<string, string>): string[] {
    return Object.keys(fields).filter(field => editedFields?.includes(map[field] ?? field));
}

export interface EntityWriteOutcome<T> {
    value: Record<string, unknown>;
    items: T[];
}

function applyEnrich<T extends { id: string; editedFields?: string[] }>(
    items: T[], id: string, kind: string, searchTool: string,
    merge: (existing: T) => T, compared: (keyof T)[], fields: object, map: Record<string, string>,
): EntityWriteOutcome<T> {
    const index = items.findIndex(item => item.id === id);
    if (index === -1) throw new Error(`No ${kind} with id "${id}". Use ${searchTool} to find the id.`);
    const existing = items[index];
    const merged = merge(existing);
    const changed = diff(existing, merged, compared);
    const kept = keptEdits(fields, existing.editedFields, map);
    if (changed.length === 0) {
        return { value: { id, changed: [], kept_user_edits: kept, note: 'Nothing new: the record already had these facts.' }, items };
    }
    const next = items.slice();
    next[index] = merged;
    return { value: { id, changed, kept_user_edits: kept }, items: next };
}

export function enrichMcpServer(servers: MCPServer[], args: unknown): EntityWriteOutcome<MCPServer> {
    const { id, fields, evidence_url } = parseArgs(EnrichMcpInput, args);
    return applyEnrich(servers, id, 'MCP server', 'search_mcp_servers',
        existing => mergeMCPRecords(existing, mcpRecord(existing, fields, evidence_url)),
        MCP_COMPARED, fields, MCP_FIELD_MAP);
}

export function enrichSkill(skills: Skill[], args: unknown): EntityWriteOutcome<Skill> {
    const { id, fields, evidence_url } = parseArgs(EnrichSkillInput, args);
    return applyEnrich(skills, id, 'skill', 'search_skills',
        existing => mergeSkillRecords(existing, skillRecord(existing, fields, evidence_url)),
        SKILL_COMPARED, fields, SKILL_FIELD_MAP);
}

function slug(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

const nameKey = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** "Filesystem" names "@modelcontextprotocol/server-filesystem"; "Filesystem" does not name "server-everything". */
function namesSameServer(existing: MCPServer, name: string): boolean {
    const wanted = nameKey(name);
    if (wanted.length < 3) return false;
    return [existing.name, existing.id.split('/').pop() ?? ''].some(candidate => {
        const key = nameKey(candidate);
        return key === wanted || (key.includes(wanted) && wanted.length >= 4) || (wanted.includes(key) && key.length >= 4);
    });
}

export function addMcpServer(servers: MCPServer[], args: unknown): EntityWriteOutcome<MCPServer> {
    const { name, evidence_url, ...fields } = parseArgs(AddMcpInput, args);
    const id = `${AGENT_SOURCE}/${slug(name) || 'server'}`;
    const record = { ...mcpRecord({ id, name, source: AGENT_SOURCE }, fields, evidence_url), name };
    // A shared repository URL is weak identity: monorepos such as modelcontextprotocol/servers
    // hold many servers. Merge on it only when the names agree; otherwise ask the agent to choose.
    const matchIndex = matchMCPIndex(servers, record);
    if (matchIndex !== -1) {
        const existing = servers[matchIndex];
        if (existing.id.toLowerCase() !== id.toLowerCase() && !namesSameServer(existing, name)) {
            throw new Error(`Another server already uses this repository: "${existing.name}" (id ${existing.id}). `
                + 'If it is the same server, call enrich_mcp_server with that id. If it is a different server in the same repository, '
                + 'call add_mcp_server again without repository_url and put the link to its folder in website_url.');
        }
    }
    // Same path as a sync page: schema check, then match by id, repository, or package.
    const next = appendMCPServers(servers, [record]);
    if (next.length > servers.length) return { value: { id, status: 'added' }, items: next };
    const matched = next.find((s, i) => s !== servers[i]);
    return { value: { id: matched?.id ?? id, status: 'merged_into_existing' }, items: next };
}
