/**
 * Takes what is left of closed services out of the stored MCP servers. Runs on every load.
 *
 * Smithery closed on 31/10/2026: a server only it listed goes, its credit on other servers goes,
 * and so does every address on its hosts. What the user marked or edited stays.
 */
import type { MCPServer } from '../types';
import { isDeadEndpoint } from './deadHosts';

const CLOSED_SOURCE = 'smithery';

const sourcesOf = (server: MCPServer): string[] => (server.source || '').split(',').map(s => s.trim()).filter(Boolean);

function repairServer(server: MCPServer): MCPServer {
    const sources = sourcesOf(server);
    const open = sources.filter(source => source !== CLOSED_SOURCE);
    const remotes = server.editedFields?.includes('remotes') ? server.remotes : server.remotes?.filter(remote => !isDeadEndpoint(remote.url));
    const sameSources = open.length === sources.length || open.length === 0;
    const sameRemotes = remotes?.length === server.remotes?.length;
    if (sameSources && sameRemotes) return server;
    return { ...server, ...(sameSources ? {} : { source: open.join(', ') }), ...(sameRemotes ? {} : { remotes }) };
}

export function withoutClosedServices(servers: MCPServer[]): MCPServer[] {
    return servers
        .filter(server => {
            const sources = sourcesOf(server);
            const onlyClosed = sources.length > 0 && sources.every(source => source === CLOSED_SOURCE);
            return !onlyClosed || !!server.isFavorite || !!server.editedFields?.length;
        })
        .map(repairServer);
}
