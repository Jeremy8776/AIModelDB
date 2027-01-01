/** What the official MCP registry says about an entry. Other sources give no status. */
import type { MCPServer } from '../types';
import { knownIds } from './recordIds';
import { parseSources } from './sourceHelpers';

const OFFICIAL = 'io.modelcontextprotocol.registry/official';

/** When the registry last changed this entry, or undefined when the registry does not list it. */
export const registryUpdatedAt = (server: Pick<MCPServer, '_meta'>): string | undefined =>
    (server._meta?.[OFFICIAL] as { updatedAt?: string } | undefined)?.updatedAt;

/** Withdrawn by its publisher: marked deprecated, or deleted from the registry while another source still lists it. */
export function isDeprecated(server: Pick<MCPServer, '_meta'>): boolean {
    const status = (server._meta?.[OFFICIAL] as { status?: unknown } | undefined)?.status;
    return status === 'deprecated' || status === 'deleted';
}

/**
 * The list after the registry deleted some entries. A server that only the registry listed goes, unless
 * it is a favourite or the user edited it. A record joined from several sources counts under each of its ids. The others stay, marked as withdrawn.
 */
export function withoutDeleted(servers: MCPServer[], deletedIds: string[]): MCPServer[] {
    const deleted = new Set(deletedIds.map(id => id.toLowerCase()));
    return servers.flatMap(server => {
        if (!knownIds(server).some(id => deleted.has(id.toLowerCase()))) return [server];
        const onlyRegistry = parseSources(server).every(source => source === 'mcp-registry');
        if (onlyRegistry && !server.isFavorite && !server.editedFields?.length) return [];
        return [{ ...server, _meta: { ...server._meta, [OFFICIAL]: { ...(server._meta?.[OFFICIAL] as object | undefined), status: 'deleted' } } }];
    });
}

/** Installable: the record has a package to run or an endpoint to connect to. */
export const isInstallable = (server: Pick<MCPServer, 'packages' | 'remotes'>): boolean =>
    Boolean(server.packages?.length || server.remotes?.length);

export type VerifiedBy = 'namespace' | 'image' | 'directory';

/** Which checks the record passed. A deprecated entry has none: its publisher no longer stands behind it. */
export function verifiedBy(server: MCPServer): VerifiedBy[] {
    if (isDeprecated(server)) return [];
    return [server.namespaceVerified && 'namespace', server.imageVerified && 'image', server.directoryVerified && 'directory']
        .filter((check): check is VerifiedBy => Boolean(check));
}
