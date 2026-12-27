/**
 * Glama MCP fetcher (glama.ai).
 *
 * Glama runs one of the largest community MCP indexes. Its REST API needs a free
 * API key sent as `Authorization: Bearer <key>` (unauthenticated calls return 401),
 * and its terms ask for visible attribution plus a link back to each record's
 * Glama listing (kept in `_meta['ai.glama'].url`):
 *
 *   GET https://glama.ai/api/mcp/v1/servers?first=100[&after=<cursor>]
 *
 * Response is cursor-paginated:
 *   { pageInfo: { endCursor, hasNextPage, ... }, servers: [ ... ] }
 *
 * Each server carries a stable id, namespace, slug, description, repository.url,
 * an optional spdxLicense, and (on some records) attributes/tools. We map to our
 * canonical MCPServer, preferring a reverse-DNS GitHub id derived from the
 * repository URL so the same server merges with the official registry / github
 * / npm sources; we fall back to a glama-namespaced id only when no repo exists.
 */

import { MCPServer } from '../../../../types';
import { licenseInfoFrom } from '../../utils/license-utils';
import { fetchSourceJson, SourceHttpError, withRateLimitRetry } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';
import { gitHubOwnerRepo } from './_shared';

const GLAMA_BASE = 'https://glama.ai/api/mcp/v1/servers';
const PAGE_SIZE = 100;

/**
 * Raw Glama server shape. Kept loose — Glama enriches detail pages with more
 * than the list endpoint returns, so most optional fields may be null/empty.
 */
interface GlamaServer {
    id: string;
    name?: string;
    slug?: string;
    namespace?: string;
    description?: string | null;
    url?: string | null;                 // glama listing page
    repository?: { url?: string | null } | null;
    spdxLicense?: { name?: string | null; url?: string | null } | string | null;
    attributes?: string[];
    tools?: Array<{ name?: string }>;
    environmentVariablesJsonSchema?: unknown;
}

interface GlamaResponse {
    pageInfo?: {
        endCursor?: string | null;
        hasNextPage?: boolean;
        startCursor?: string | null;
        hasPreviousPage?: boolean;
    };
    servers?: unknown;
}

/** Normalize the spdxLicense union into a license name string (or null). */
function licenseName(spdx: GlamaServer['spdxLicense']): string | null {
    if (!spdx) return null;
    if (typeof spdx === 'string') return spdx || null;
    return spdx.name || null;
}

/**
 * Map a raw Glama server to our canonical MCPServer.
 *
 * Identity: prefer `io.github.<owner>/<repo>` (lowercased) from the repository
 * URL so records merge with registry/github/npm. Without a GitHub repo we fall
 * back to `ai.glama.<namespace>/<slug>` which is still stable across syncs.
 */
export function mapGlamaServerToMCPServer(raw: GlamaServer): MCPServer {
    const repoUrl = raw.repository?.url ?? null;
    const gh = gitHubOwnerRepo(repoUrl);
    const slug = raw.slug || raw.id;
    const ns = (raw.namespace || 'glama').toLowerCase();
    const id = gh
        ? `io.github.${gh.owner}/${gh.repo}`.toLowerCase()
        : `ai.glama.${ns}/${slug}`.toLowerCase();

    const name = raw.name || slug;
    const license = licenseName(raw.spdxLicense);
    const spdx = typeof raw.spdxLicense === 'object' && raw.spdxLicense ? raw.spdxLicense : null;

    // Glama exposes capabilities indirectly: a non-empty tools[] means the
    // server advertises tools. We surface that as the canonical "tools"
    // capability rather than fabricating resources/prompts.
    const capabilities = raw.tools && raw.tools.length > 0 ? ['tools'] : undefined;

    return {
        id,
        name,
        description: raw.description ?? null,
        version: null,
        repository: repoUrl ? { url: repoUrl, source: 'github' } : null,
        websiteUrl: null,
        packages: undefined,
        remotes: undefined,
        capabilities,
        source: 'glama',
        publishedAt: null,
        updatedAt: null,
        namespaceVerified: false,
        imageVerified: false,
        // Glama is a curated directory — listing here is a directory signal.
        directoryVerified: true,
        license: licenseInfoFrom(license, spdx?.url),
        tags: raw.attributes ?? [],
        downloads: null,
        isFavorite: false,
        editedFields: [],
        _meta: {
            'ai.glama': {
                glamaId: raw.id,
                slug: raw.slug,
                namespace: raw.namespace,
                url: raw.url,
                toolCount: raw.tools?.length ?? 0,
            },
        },
    };
}

/** Raised when Glama rejects or is missing the API key, so callers can say what to fix. */
export class GlamaAuthError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'GlamaAuthError';
    }
}

const AUTH_HELP = 'Add a Glama API key in Settings > Data Sources (create one at glama.ai/settings/api-keys).';

async function fetchPage(url: string, apiKey: string, signal?: AbortSignal): Promise<GlamaResponse> {
    try {
        return await withRateLimitRetry(
            () => fetchSourceJson<GlamaResponse>(url, { headers: { Authorization: `Bearer ${apiKey}` }, signal }), signal);
    } catch (err) {
        if (err instanceof SourceHttpError && (err.status === 401 || err.status === 403)) {
            throw new GlamaAuthError(`Glama rejected the API key. ${AUTH_HELP}`);
        }
        throw err;
    }
}

export interface GlamaFetchOptions {
    /** Soft cap on total servers fetched across pages. Default 1000. */
    maxServers?: number;
    /** Per-page size hint (Glama caps internally). Default 100. */
    pageSize?: number;
    /** Optional callback after each page; useful for streaming UI updates. */
    onPage?: (servers: MCPServer[], pageIndex: number) => void;
    /** Glama's API requires a bearer token (free, created in the Glama account settings). */
    apiKey?: string;
    abortSignal?: AbortSignal;
}

/**
 * Fetch MCP servers from Glama, following the `endCursor` pagination until the
 * cap is hit, the API reports no further pages, or the page returns empty.
 * Deduped by mapped id (repo-derived ids collapse duplicates across pages).
 */
export async function fetchMCPServersFromGlama(
    options: GlamaFetchOptions = {}
): Promise<MCPServer[]> {
    const apiKey = options.apiKey?.trim();
    if (!apiKey) throw new GlamaAuthError(`Glama needs an API key. ${AUTH_HELP}`);
    const pageSize = options.pageSize ?? PAGE_SIZE;
    const maxServers = options.maxServers ?? 1000;

    const seen = new Map<string, MCPServer>();
    let cursor: string | undefined;
    let pageIndex = 0;

    while (seen.size < maxServers) {
        const params = new URLSearchParams({ first: String(pageSize) });
        if (cursor) params.set('after', cursor);
        const url = `${GLAMA_BASE}?${params.toString()}`;

        const data = await fetchPage(url, apiKey, options.abortSignal);
        const servers = requireList<GlamaServer>(data?.servers, 'Glama');
        if (servers.length === 0) break;

        const mapped: MCPServer[] = [];
        for (const raw of servers) {
            const server = mapGlamaServerToMCPServer(raw);
            if (!seen.has(server.id)) {
                seen.set(server.id, server);
                mapped.push(server);
            }
        }
        if (options.onPage && mapped.length > 0) options.onPage(mapped, pageIndex);

        pageIndex++;
        const next = data.pageInfo?.endCursor;
        if (!data.pageInfo?.hasNextPage || !next) break;
        cursor = next;
    }

    return Array.from(seen.values()).slice(0, maxServers);
}
