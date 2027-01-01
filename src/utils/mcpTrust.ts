/**
 * The order of the MCP servers, and the reasons for it.
 *
 * From first to last: published by a main vendor or signed by Docker, can be installed, listed by more
 * sources that do not copy each other, updated in the last half year, more installs. Deprecated servers
 * come last. The rows show the reasons, never a score: the number here only puts servers in order.
 *
 * None of this says that a server is safe.
 */
import type { MCPServer } from '../types';
import { isMainVendor } from '../services/sources/mainVendors';
import { realSources } from './agentSource';
import { dateValue } from './compare';
import { isDeprecated, isInstallable } from './mcpStatus';

/** Sources where the vendor or the protocol project lists its own servers. */
const FIRST_PARTY_SOURCES = new Set(['reference-servers', 'cloudflare', 'microsoft']);
const HALF_YEAR_MS = 183 * 24 * 60 * 60 * 1000;

/** From the vendor itself: its own registry namespace, or its own published list. */
export const isOfficial = (server: MCPServer): boolean =>
    !isDeprecated(server) && (isMainVendor(server.id) || realSources(server.source).some(source => FIRST_PARTY_SOURCES.has(source)));

export const sourceCount = (server: MCPServer): number => new Set(realSources(server.source)).size;

const ranks = new WeakMap<MCPServer, number>();

/** Higher comes first. Kept for each record, because a sort asks for it many times. */
export function trustRank(server: MCPServer): number {
    let rank = ranks.get(server);
    if (rank === undefined) {
        const updated = dateValue(server.updatedAt ?? server.publishedAt);
        rank = isDeprecated(server) ? -1
            : (isOfficial(server) || server.imageVerified ? 1000 : 0)
            + (isInstallable(server) ? 500 : 0)
            + Math.min(sourceCount(server), 9) * 10
            + (updated !== null && Date.now() - updated < HALF_YEAR_MS ? 5 : 0);
        ranks.set(server, rank);
    }
    return rank;
}

export const compareTrust = (a: MCPServer, b: MCPServer): number =>
    trustRank(b) - trustRank(a) || (b.downloads ?? 0) - (a.downloads ?? 0) || a.name.localeCompare(b.name);
