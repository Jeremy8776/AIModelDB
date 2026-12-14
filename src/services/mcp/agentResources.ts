/**
 * Records exposed as MCP resources: aimodeldb://model/<id>,
 * aimodeldb://mcp-server/<id> and aimodeldb://skill/<id>.
 *
 * Ids can hold "/" (io.github.user/repo), so the id part is percent-encoded.
 * The main process (electron/mcp/resources.js) builds the same URIs for
 * resource links in tool results; a test keeps the two in step.
 *
 * Invariants:
 * - resources/list pages through every record, RESOURCE_PAGE at a time, with
 *   the next offset as an opaque cursor string.
 * - A URI that names no record throws an error starting "Resource not found",
 *   which the main process turns into JSON-RPC error -32602.
 */
import { MCPServer, Model, Skill } from '../../types';
import { missingModelFields } from './agentRows';
import { RecordKind, validationKey, ValidationMap } from './agentValidation';

export const RESOURCE_SCHEME = 'aimodeldb:';
export const RESOURCE_PAGE = 100;
export const NOT_FOUND = 'Resource not found';

const SEGMENT: Record<RecordKind, string> = { model: 'model', mcp_server: 'mcp-server', skill: 'skill' };
const KIND_OF: Record<string, RecordKind> = { model: 'model', 'mcp-server': 'mcp_server', skill: 'skill' };

export function resourceUri(kind: RecordKind, id: string): string {
    return `aimodeldb://${SEGMENT[kind]}/${encodeURIComponent(id)}`;
}

export function parseResourceUri(uri: string): { kind: RecordKind; id: string } | null {
    const match = /^aimodeldb:\/\/([a-z-]+)\/(.+)$/.exec(uri);
    if (!match || !KIND_OF[match[1]]) return null;
    try {
        return { kind: KIND_OF[match[1]], id: decodeURIComponent(match[2]) };
    } catch {
        return null;
    }
}

interface ResourceData {
    models: Model[];
    servers: MCPServer[];
    skills: Skill[];
    validations?: ValidationMap;
}

const shortText = (text: string | null | undefined, max = 160) =>
    (text ? (text.length > max ? `${text.slice(0, max - 1)}…` : text) : undefined);

export function listResources(data: ResourceData, args: Record<string, unknown>) {
    const offset = typeof args.cursor === 'string' && /^\d+$/.test(args.cursor) ? Number(args.cursor) : 0;
    const total = data.models.length + data.servers.length + data.skills.length;
    const resources: object[] = [];
    for (let i = offset; i < Math.min(offset + RESOURCE_PAGE, total); i++) {
        if (i < data.models.length) {
            const m = data.models[i];
            resources.push({ uri: resourceUri('model', m.id), name: m.name, title: m.provider ? `${m.name} (${m.provider})` : m.name, description: shortText(m.description), mimeType: 'application/json' });
        } else if (i < data.models.length + data.servers.length) {
            const s = data.servers[i - data.models.length];
            resources.push({ uri: resourceUri('mcp_server', s.id), name: s.name, title: `MCP server: ${s.name}`, description: shortText(s.description), mimeType: 'application/json' });
        } else {
            const s = data.skills[i - data.models.length - data.servers.length];
            resources.push({ uri: resourceUri('skill', s.id), name: s.name, title: `Skill: ${s.name}`, description: shortText(s.description), mimeType: 'application/json' });
        }
    }
    const next = offset + RESOURCE_PAGE;
    return next < total ? { resources, nextCursor: String(next) } : { resources };
}

export function readResource(data: ResourceData, args: Record<string, unknown>) {
    const uri = typeof args.uri === 'string' ? args.uri : '';
    const parsed = parseResourceUri(uri);
    if (!parsed) throw new Error(`${NOT_FOUND}: ${uri}`);
    const { kind, id } = parsed;
    const list: { id: string }[] = kind === 'model' ? data.models : kind === 'mcp_server' ? data.servers : data.skills;
    const record = list.find(item => item.id === id);
    if (!record) throw new Error(`${NOT_FOUND}: ${uri}`);
    const entry = data.validations?.get(validationKey(kind, id));
    const extra: Record<string, unknown> = { last_validated: entry ? { at: entry.at, verdict: entry.verdict } : null };
    if (kind === 'model') extra.missing = missingModelFields(record as Model);
    return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify({ ...record, ...extra }, null, 2) }] };
}
