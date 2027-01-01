/**
 * Takes what is left of closed and removed sources out of the stored MCP servers and skills. Runs on
 * every load. What the user marked or edited stays.
 *
 *  - Smithery closed on 31/10/2026: a server only it listed goes, its credit on other servers goes,
 *    and so does every address on its hosts.
 *  - Apify counts only from five users since 0.12. Nine in ten of its stored servers had fewer.
 *  - cursor-rules-awesome (one npm package) is not a source any more.
 */
import { MIN_APIFY_USERS } from '../services/api/fetchers/mcp/apify';
import type { MCPServer, Skill } from '../types';
import { isDeadEndpoint } from './deadHosts';

const CLOSED_SOURCE = 'smithery';

type Stored = Pick<MCPServer | Skill, 'source' | 'isFavorite' | 'editedFields'>;
const sourcesOf = (record: Stored): string[] => (record.source || '').split(',').map(s => s.trim()).filter(Boolean);
const isOnlyFrom = (record: Stored, source: string): boolean => {
    const sources = sourcesOf(record);
    return sources.length > 0 && sources.every(name => name === source);
};
const isKept = (record: Stored): boolean => !!record.isFavorite || !!record.editedFields?.length;

function repairServer(server: MCPServer): MCPServer {
    const sources = sourcesOf(server);
    const open = sources.filter(source => source !== CLOSED_SOURCE);
    const remotes = server.editedFields?.includes('remotes') ? server.remotes : server.remotes?.filter(remote => !isDeadEndpoint(remote.url));
    const sameSources = open.length === sources.length || open.length === 0;
    const sameRemotes = remotes?.length === server.remotes?.length;
    if (sameSources && sameRemotes) return server;
    return { ...server, ...(sameSources ? {} : { source: open.join(', ') }), ...(sameRemotes ? {} : { remotes }) };
}

const isUnusedActor = (server: MCPServer): boolean =>
    isOnlyFrom(server, 'apify') && typeof server.downloads === 'number' && server.downloads < MIN_APIFY_USERS;

export const withoutClosedServices = (servers: MCPServer[]): MCPServer[] => servers
    .filter(server => isKept(server) || !(isOnlyFrom(server, CLOSED_SOURCE) || isUnusedActor(server)))
    .map(repairServer);

export const withoutRemovedSkills = (skills: Skill[]): Skill[] =>
    skills.filter(skill => isKept(skill) || !isOnlyFrom(skill, 'cursor-rules-awesome'));
