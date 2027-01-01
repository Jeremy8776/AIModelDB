/**
 * Apify Store fetcher, MCP servers only.
 *
 * Source: https://api.apify.com/v2/store?category=MCP_SERVERS (public, no key).
 * Many publishers put an ordinary scraper in this category, so an entry counts only when its
 * name or title says MCP and at least five people use it. Nine in ten have fewer. The whole category (over 2,000) has to be read to find those.
 */

import { MCPServer } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson, withRateLimitRetry } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';

const STORE_URL = 'https://api.apify.com/v2/store';
const PAGE_SIZE = 1000;
const MAX_PAGES = 10;
export const MIN_APIFY_USERS = 5;

export interface ApifyActor {
    id: string;
    name: string;
    username: string;
    title?: string;
    description?: string | null;
    categories?: string[];
    url?: string;
    isVerified?: boolean;
    stats?: { totalUsers?: number; totalRuns?: number };
}

export const isMCPActor = (raw: ApifyActor): boolean =>
    (raw.stats?.totalUsers ?? 0) >= MIN_APIFY_USERS && /(^|[^a-z])mcp([^a-z]|$)/i.test(`${raw.name} ${raw.title || ''}`);

export function mapApifyActor(raw: ApifyActor): MCPServer {
    const ref = `${raw.username}/${raw.name}`;
    return {
        id: `com.apify/${ref}`.toLowerCase(),
        name: raw.title || raw.name,
        description: raw.description || null,
        version: null,
        repository: null,
        websiteUrl: raw.url || `https://apify.com/${ref}`,
        packages: undefined,
        remotes: undefined,
        capabilities: undefined,
        source: 'apify',
        publishedAt: null,
        updatedAt: null,
        namespaceVerified: false,
        imageVerified: false,
        directoryVerified: raw.isVerified === true,
        license: UNKNOWN_LICENSE,
        tags: ['hosted', ...(raw.categories || []).filter(c => c !== 'MCP_SERVERS').map(c => c.toLowerCase().replace(/_/g, '-'))],
        // Runs are not installs. The user count is the nearest thing to one.
        downloads: raw.stats?.totalUsers ?? null,
        isFavorite: false,
        editedFields: [],
        _meta: { 'com.apify': { actorId: raw.id, totalRuns: raw.stats?.totalRuns } },
    };
}

export interface ApifyFetchOptions {
    onPage?: (servers: MCPServer[], pageIndex: number) => void;
    abortSignal?: AbortSignal;
}

export async function fetchMCPServersFromApify(options: ApifyFetchOptions = {}): Promise<MCPServer[]> {
    const signal = options.abortSignal;
    const all: MCPServer[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
        const url = `${STORE_URL}?category=MCP_SERVERS&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
        const data = await withRateLimitRetry(() => fetchSourceJson<{ data?: { items?: unknown } }>(url, { signal }), signal);
        const items = requireList<ApifyActor>(data?.data?.items, 'Apify');
        const servers = items.filter(actor => actor?.name && actor.username && isMCPActor(actor)).map(mapApifyActor);
        all.push(...servers);
        if (servers.length > 0) options.onPage?.(servers, page);
        if (items.length < PAGE_SIZE) break;
    }
    return all;
}
