/**
 * "Queue for my review" mode: an agent write becomes a PendingChange the user
 * approves or rejects in the app's review pop-up (AgentReviewModal), or in the
 * agent's chat for clients trusted to approve there, instead of landing at once.
 *
 * A PendingChange keeps the tool name and its arguments. Approving re-runs the
 * same tool against the data as it is then (direct mode), so a sync between
 * the agent's call and the approval cannot be overwritten by a stale copy.
 * The before/after values stored here are only for display.
 *
 * Agent flags (submit_validation with verdict flagged) are PendingChanges of
 * type "flag": keep the record, or remove it.
 */
import type { MCPServer, Model, Skill } from '../../types';
import type { AgentData, AgentFlag, AgentToolResult } from './agentTools';
import type { RecordKind } from './agentValidation';

export interface FieldChange {
    field: string;
    before: string;
    after: string;
}

export interface PendingChange {
    id: string;
    type: 'edit' | 'flag';
    tool: string;
    args: unknown;
    kind: RecordKind;
    recordId: string;
    recordName: string;
    client?: string;
    createdAt: string;
    evidence_url: string;
    changes: FieldChange[];
    /** Flags only: what the agent says is wrong. */
    reason?: string;
    /** True when the tool would add a new record rather than change one. */
    isNew?: boolean;
}

const TOOL_KIND: Record<string, RecordKind> = {
    enrich_model: 'model', add_model: 'model',
    enrich_mcp_server: 'mcp_server', add_mcp_server: 'mcp_server',
    enrich_skill: 'skill',
};

const DISPLAY_MAX = 160;

export function hasWrites(result: AgentToolResult): boolean {
    return Boolean(result.nextModels || result.nextServers || result.nextSkills);
}

/** Short, readable form of a field value for the review list. */
export function displayValue(value: unknown): string {
    if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) return '(none)';
    if (typeof value === 'string') return value.length > DISPLAY_MAX ? `${value.slice(0, DISPLAY_MAX - 1)}…` : value;
    if (typeof value === 'object' && !Array.isArray(value) && 'name' in (value as object)) {
        const named = value as { name: unknown; type?: unknown };
        return named.type ? `${String(named.name)} (${String(named.type)})` : String(named.name);
    }
    if (typeof value === 'object' && !Array.isArray(value) && 'url' in (value as object)) return String((value as { url: unknown }).url);
    const text = JSON.stringify(value);
    return text.length > DISPLAY_MAX ? `${text.slice(0, DISPLAY_MAX - 1)}…` : text;
}

/** Record field names for the tool's reported changes (input names can differ). */
const FIELD_ALIASES: Record<string, string> = { website_url: 'websiteUrl', repository_url: 'repository', runtimes: 'requires' };

type AnyRecord = Model | MCPServer | Skill;

function listFor(kind: RecordKind, data: { models: Model[]; servers: MCPServer[]; skills: Skill[] }): AnyRecord[] {
    return kind === 'model' ? data.models : kind === 'mcp_server' ? data.servers : data.skills;
}

function nextListFor(kind: RecordKind, result: AgentToolResult): AnyRecord[] | undefined {
    return kind === 'model' ? result.nextModels : kind === 'mcp_server' ? result.nextServers : result.nextSkills;
}

export function toolKind(tool: string, args: unknown): RecordKind | null {
    if (TOOL_KIND[tool]) return TOOL_KIND[tool];
    const kind = args && typeof args === 'object' ? (args as { kind?: unknown }).kind : undefined;
    return kind === 'model' || kind === 'mcp_server' || kind === 'skill' ? kind : null;
}

export function buildPendingChange(input: {
    id: string;
    tool: string;
    args: unknown;
    result: AgentToolResult;
    data: AgentData;
    client?: string;
    now?: Date;
}): PendingChange {
    const { tool, args, result, data } = input;
    const kind = toolKind(tool, args);
    if (!kind) throw new Error(`Tool ${tool} cannot be queued.`);
    const value = (result.value ?? {}) as { id?: string; changed?: string[] };
    const recordId = String(value.id ?? '');
    const before = listFor(kind, data).find(r => r.id === recordId) as Record<string, unknown> | undefined;
    const after = nextListFor(kind, result)?.find(r => r.id === recordId) as Record<string, unknown> | undefined;
    const fields = value.changed && value.changed.length > 0
        ? value.changed
        : Object.keys(after ?? {}).filter(k => !['id', 'name', 'editedFields', '_meta', 'source'].includes(k));
    const changes = fields.map(field => {
        const key = FIELD_ALIASES[field] ?? field;
        return { field, before: displayValue(before?.[key]), after: displayValue(after?.[key]) };
    }).filter(change => change.before !== change.after);
    const evidence = args && typeof args === 'object' ? (args as { evidence_url?: unknown }).evidence_url : undefined;
    return {
        id: input.id,
        type: 'edit',
        tool,
        args,
        kind,
        recordId,
        recordName: String(after?.name ?? before?.name ?? recordId),
        client: input.client,
        createdAt: (input.now ?? new Date()).toISOString(),
        evidence_url: typeof evidence === 'string' ? evidence : '',
        changes,
        isNew: !before,
    };
}

export function buildFlagChange(id: string, flag: AgentFlag, client?: string, now = new Date()): PendingChange {
    return {
        id,
        type: 'flag',
        tool: 'submit_validation',
        args: null,
        kind: flag.kind,
        recordId: flag.id,
        recordName: flag.name,
        client,
        createdAt: now.toISOString(),
        evidence_url: flag.evidence_url,
        changes: [],
        reason: flag.reason,
    };
}

/**
 * The value an agent gets back when its write was queued instead of applied.
 * `review` feeds the review view in the agent's chat; approveInChat says
 * whether that view may show Approve and Reject (the client's trust level).
 */
export function queuedValue(change: PendingChange, approveInChat = false) {
    return {
        id: change.recordId,
        status: 'queued_for_review',
        review_id: change.id,
        would_change: change.changes.map(c => c.field),
        note: change.type === 'flag'
            ? 'The user decides in the app whether to keep or remove this record.'
            : 'The user reviews agent edits in the app before they apply.',
        review: {
            type: change.type,
            kind: change.kind,
            record_name: change.recordName,
            client: change.client ?? null,
            evidence_url: change.evidence_url,
            reason: change.reason ?? null,
            is_new: change.isNew === true,
            changes: change.changes,
            approve_in_chat: approveInChat,
        },
    };
}

/** Removes a record (flag answered "remove"). Returns the same list when absent. */
export function withoutRecord<T extends { id: string }>(items: T[], id: string): T[] {
    const next = items.filter(item => item.id !== id);
    return next.length === items.length ? items : next;
}
