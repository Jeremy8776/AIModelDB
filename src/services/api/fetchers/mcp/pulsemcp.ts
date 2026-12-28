/**
 * PulseMCP fetcher.
 *
 * Source: https://www.pulsemcp.com/catalog/global.json (public, free, no key). It is an index of
 * about 60 part files, each with some 350 entries in the format of the official registry.
 *
 * A server that has its own registry name keeps it as the id, so it joins the official record.
 * PulseMCP names the others "com.pulsemcp.mirror/...". Verified status and visitor counts are
 * only in the paid plan: the free files hold a notice there, which must not be stored as data.
 *
 * shortcut: 5,000 servers at most of over 20,000. The MCP list needs speed work before it can
 * hold them all (docs/ROADMAP.md, "Full MCP registry").
 */

import { MCPServer } from '../../../../types';
import { MCPServerSchema } from '../../schemas';
import { fetchSourceJson, withRateLimitRetry } from '../../utils/source-http';
import { requireList, trackParts } from '../../utils/source-result';
import { mapRegistryEntryToMCPServer, RawRegistryEntry } from './official-registry';

const INDEX_URL = 'https://www.pulsemcp.com/catalog/global.json';
const PART_PREFIX = 'https://www.pulsemcp.com/catalog/';
const CAP = 5000;
/** Part files at a time. Each is about 500 KB. */
const BATCH = 3;

type RegistryServer = RawRegistryEntry['server'];

export interface PulseEntry {
    data?: Omit<RegistryServer, 'remotes'> & {
        /** Publishers write these cards by hand, and some spell `type` another way. */
        remotes?: { url?: string; type?: string; transportType?: string; transport?: string; headers?: NonNullable<RegistryServer['remotes']>[number]['headers'] }[];
    };
    extensions?: {
        'com.pulsemcp/server'?: { name?: string; description?: string };
        'com.pulsemcp/source'?: { listingUrl?: string };
    };
}

/** Map one catalogue entry with the official registry's mapper. Null when it has no server document. Pure. */
export function mapPulseEntry({ data, extensions }: PulseEntry): MCPServer | null {
    if (!data?.name || typeof data.name !== 'string') return null;
    const { packages, remotes } = data;
    const listing = extensions?.['com.pulsemcp/server'];
    const listingUrl = extensions?.['com.pulsemcp/source']?.listingUrl;
    const server = mapRegistryEntryToMCPServer({
        server: {
            ...data,
            repository: data.repository?.url ? data.repository : undefined,
            packages: Array.isArray(packages)
                ? packages.filter(pkg => typeof pkg?.registryType === 'string' && typeof pkg.identifier === 'string') : undefined,
            remotes: Array.isArray(remotes) ? remotes.filter(remote => remote && typeof remote === 'object').map(remote => ({
                url: remote.url,
                headers: remote.headers,
                type: [remote.type, remote.transportType, remote.transport].find(type => typeof type === 'string') ?? 'streamable-http',
            })) : undefined,
        },
    });
    return {
        ...server,
        // The one in the server document is cut at 100 characters.
        description: listing?.description || server.description,
        // 0.0.0 is PulseMCP's filler for "not known".
        version: server.version === '0.0.0' ? null : server.version,
        websiteUrl: server.websiteUrl || listingUrl || null,
        source: 'pulsemcp',
        _meta: { ...server._meta, 'com.pulsemcp': { listingUrl } },
    };
}

/** The merge drops a record that fails the schema without a word. Checked here, the sync can count it. */
function readEntry(entry: PulseEntry | null): MCPServer | null {
    const server = entry ? mapPulseEntry(entry) : null;
    if (server) MCPServerSchema.parse(server);
    return server;
}

export async function fetchMCPServersFromPulse(
    options: { abortSignal?: AbortSignal; onWarning?: (message: string) => void } = {}
): Promise<MCPServer[]> {
    const signal = options.abortSignal;
    const read = (url: string) => withRateLimitRetry(() => fetchSourceJson<{ entries?: unknown }>(url, { signal }), signal);
    const index = requireList<{ url?: string }>((await read(INDEX_URL))?.entries, 'PulseMCP');
    const urls = index.map(entry => entry?.url || '').filter(url => url.startsWith(PART_PREFIX));
    if (urls.length === 0) throw new Error('PulseMCP answered in a format this app does not know.');

    const parts = trackParts();
    const servers = new Map<string, MCPServer>();
    let unread = urls.length;
    let leftOut = false;
    for (let i = 0; i < urls.length && servers.size < CAP; i += BATCH) {
        unread = Math.max(0, urls.length - i - BATCH);
        const pages = await Promise.all(urls.slice(i, i + BATCH).map(url =>
            parts.attempt(async () => requireList<PulseEntry>((await read(url))?.entries, 'PulseMCP'))));
        for (const server of parts.mapEach(pages.flatMap(page => page || []), readEntry)) {
            if (servers.has(server.id)) continue;
            if (servers.size < CAP) servers.set(server.id, server);
            else leftOut = true;
        }
    }
    if (unread > 0 || leftOut) {
        parts.limit(`PulseMCP lists more than the ${servers.size.toLocaleString('en-GB')} servers read in one sync, so the list is not complete.`);
    }
    parts.finish(servers.size).forEach(warning => options.onWarning?.(warning));
    return Array.from(servers.values());
}
