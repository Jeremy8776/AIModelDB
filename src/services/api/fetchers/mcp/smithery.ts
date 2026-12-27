/**
 * Smithery MCP registry fetcher.
 *
 * Source: https://registry.smithery.ai/servers (public listing, no key).
 * Shape: { servers: [{ qualifiedName, displayName, description, verified,
 *         useCount, remote, homepage, createdAt }], pagination: { currentPage,
 *         totalPages } }. The list comes back most-used first, so capping at
 * `maxServers` keeps the servers people actually use.
 *
 * The listing has no repository URL, so ids are `ai.smithery/<qualifiedName>`.
 */

import { MCPServer } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson, withRateLimitRetry } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';

const SMITHERY_URL = 'https://registry.smithery.ai/servers';
const PAGE_SIZE = 100;

export interface SmitheryServer {
    qualifiedName: string;
    displayName?: string;
    description?: string | null;
    verified?: boolean;
    useCount?: number;
    remote?: boolean;
    isDeployed?: boolean;
    homepage?: string | null;
    createdAt?: string | null;
    iconUrl?: string | null;
}

interface SmitheryResponse {
    servers?: unknown;
    pagination?: { currentPage?: number; totalPages?: number };
}

export function mapSmitheryServer(raw: SmitheryServer): MCPServer {
    return {
        id: `ai.smithery/${raw.qualifiedName}`.toLowerCase(),
        name: raw.displayName || raw.qualifiedName,
        description: raw.description ?? null,
        version: null,
        repository: null,
        websiteUrl: raw.homepage || `https://smithery.ai/server/${raw.qualifiedName}`,
        packages: undefined,
        remotes: undefined,
        capabilities: undefined,
        source: 'smithery',
        publishedAt: raw.createdAt ?? null,
        updatedAt: null,
        namespaceVerified: false,
        imageVerified: false,
        directoryVerified: raw.verified === true,
        license: UNKNOWN_LICENSE,
        tags: raw.remote ? ['remote'] : [],
        downloads: raw.useCount ?? null,
        isFavorite: false,
        editedFields: [],
        _meta: {
            'ai.smithery': {
                qualifiedName: raw.qualifiedName,
                useCount: raw.useCount,
                remote: raw.remote,
                isDeployed: raw.isDeployed,
                listingUrl: `https://smithery.ai/server/${raw.qualifiedName}`,
            },
        },
    };
}

export interface SmitheryFetchOptions {
    /** Cap on servers pulled. Default 1000 (the registry holds 20,000+). */
    maxServers?: number;
    onPage?: (servers: MCPServer[], pageIndex: number) => void;
    abortSignal?: AbortSignal;
}

export async function fetchMCPServersFromSmithery(options: SmitheryFetchOptions = {}): Promise<MCPServer[]> {
    const maxServers = options.maxServers ?? 1000;
    const all: MCPServer[] = [];

    for (let page = 1; all.length < maxServers; page++) {
        const data = await withRateLimitRetry(
            () => fetchSourceJson<SmitheryResponse>(`${SMITHERY_URL}?page=${page}&pageSize=${PAGE_SIZE}`, { signal: options.abortSignal }),
            options.abortSignal
        );
        const servers = requireList<SmitheryServer>(data?.servers, 'Smithery')
            .filter(s => s?.qualifiedName)
            .slice(0, maxServers - all.length)
            .map(mapSmitheryServer);
        if (servers.length === 0) break;
        all.push(...servers);
        options.onPage?.(servers, page - 1);
        if (page >= (data?.pagination?.totalPages ?? page)) break;
    }

    return all;
}
