/** What the official MCP registry says about an entry. Other sources give no status. */
import type { MCPServer } from '../types';

const OFFICIAL = 'io.modelcontextprotocol.registry/official';

export function isDeprecated(server: Pick<MCPServer, '_meta'>): boolean {
    return (server._meta?.[OFFICIAL] as { status?: unknown } | undefined)?.status === 'deprecated';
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
