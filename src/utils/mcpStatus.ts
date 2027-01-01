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
 * The ids a record keeps when the registry still lists it under another id, or null when it does not.
 * A publisher who renames a server publishes it again and deletes the old entry, and both are one record here.
 * shortcut: a record does not say which source gave which id, so an entry is taken to be left when there are more
 * ids than other sources. When in doubt the record counts as withdrawn. Store the source of each id if that is reported.
 */
function idsStillListed(server: MCPServer, deleted: ReadonlySet<string>): string[] | null {
    const left = knownIds(server).filter(id => !deleted.has(id.toLowerCase()));
    const otherSources = parseSources(server).filter(source => source !== 'mcp-registry');
    return left.length > otherSources.length ? left : null;
}

/**
 * The list after the registry deleted some entries. A record joined from several entries or sources
 * counts under each of its ids:
 *  - while the registry still lists it under another id, it stays and only loses the deleted ids;
 *  - a server that only the registry listed goes, unless it is a favourite or the user edited it;
 *  - the others stay, marked as withdrawn.
 */
export function withoutDeleted(servers: MCPServer[], deletedIds: string[]): MCPServer[] {
    const deleted = new Set(deletedIds.map(id => id.toLowerCase()));
    return servers.flatMap(server => {
        if (!knownIds(server).some(id => deleted.has(id.toLowerCase()))) return [server];
        const listed = idsStillListed(server, deleted);
        if (listed) {
            const [id, ...mergedIds] = listed;
            return [{ ...server, id, mergedIds: mergedIds.length > 0 ? mergedIds : undefined }];
        }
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
