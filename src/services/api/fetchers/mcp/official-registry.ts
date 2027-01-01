/**
 * Official MCP Registry fetcher (registry.modelcontextprotocol.io).
 *
 * Canonical source — REST API, no auth required, cursor-paginated.
 * Schema: https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json
 *
 * Without `version=latest` the list holds one record per published version.
 */

import { isDeadEndpoint } from '../../../../utils/deadHosts';
import { MCPServer, MCPPackage, MCPRemote } from '../../../../types';
import { sanitizeMeta } from '../../../../utils/sourceHelpers';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson, withRateLimitRetry } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';

const REGISTRY_BASE = 'https://registry.modelcontextprotocol.io';
const PAGE_SIZE = 100;
const MAX_SERVERS = 10_000;
const MAX_PAGES = 150;

/**
 * Raw shape of an entry returned by the registry. Kept loose because the
 * registry evolves; we map to our canonical MCPServer at the seam.
 */
export interface RawRegistryEntry {
    server: {
        $schema?: string;
        name: string;                          // canonical id, e.g. 'io.github.user/repo'
        title?: string;
        description?: string;
        version?: string;
        websiteUrl?: string;
        repository?: {
            url: string;
            source?: string;
            subfolder?: string;
        };
        packages?: Array<{
            registryType: string;
            registryBaseUrl?: string;
            identifier: string;
            version?: string;
            runtimeHint?: string;
            transport?: { type: string };
            runtimeArguments?: unknown[];
            packageArguments?: unknown[];
            fileSha256?: string;
            environmentVariables?: Array<{
                name: string;
                description?: string;
                isRequired?: boolean;
                isSecret?: boolean;
                default?: string;
            }>;
        }>;
        remotes?: Array<{
            type: string;
            url?: string;
            headers?: Array<{
                name: string;
                isRequired?: boolean;
                isSecret?: boolean;
                value?: string;
            }>;
        }>;
    };
    _meta?: {
        'io.modelcontextprotocol.registry/official'?: {
            status?: 'active' | 'deprecated' | 'deleted';
            statusChangedAt?: string;
            publishedAt?: string;
            updatedAt?: string;
            isLatest?: boolean;
        };
        [key: string]: unknown;
    };
}

interface RegistryResponse {
    servers?: unknown;
    metadata?: {
        nextCursor?: string;
        count?: number;
    };
}

/**
 * Normalize a registryType string to our canonical union.
 */
function normalizeRegistryType(raw: string): MCPPackage['registryType'] {
    const r = raw.toLowerCase();
    if (r === 'npm' || r === 'pypi' || r === 'oci' || r === 'nuget' || r === 'cargo' || r === 'mcpb') return r;
    return 'other';
}

/**
 * Normalize a remote/transport type string. The registry uses
 * 'streamable-http' as the modern canonical; older entries may say 'http'.
 *
 * Anything we don't recognize falls back to 'streamable-http' (the safest
 * web-shaped default) but we warn in dev so a registry-side transport addition
 * doesn't silently mislabel records — the canonical union below should be
 * extended to match.
 */
function normalizeTransportType(raw: string): MCPRemote['type'] {
    const r = raw.toLowerCase();
    if (r === 'stdio' || r === 'sse' || r === 'streamable-http' || r === 'websocket') return r;
    if (r === 'http' || r === 'https') return 'streamable-http';
    if (import.meta.env?.DEV) {
        console.warn(`[MCP registry] Unknown transport "${raw}" — coercing to streamable-http. Update MCPRemote['type'] if this is real.`);
    }
    return 'streamable-http';
}

/**
 * Normalize runtimeHint — registry uses values like 'npx', 'uvx', 'docker', etc.
 * Map common ones to our canonical runtime values; pass through the rest.
 */
function normalizeRuntimeHint(raw?: string): MCPPackage['runtimeHint'] {
    if (!raw) return null;
    const r = raw.toLowerCase();
    if (r === 'npx' || r === 'node') return 'node';
    if (r === 'uvx' || r === 'pip' || r === 'python' || r === 'python3') return 'python';
    if (r === 'docker' || r === 'docker-compose') return 'docker';
    return 'binary';
}

/**
 * Map a raw registry entry to our canonical MCPServer record.
 * Pulls the official _meta into both top-level verification flags and
 * a per-source _meta bag for forward-compat with non-official fields.
 */
export function mapRegistryEntryToMCPServer(raw: RawRegistryEntry): MCPServer {
    const s = raw.server;
    const official = raw._meta?.['io.modelcontextprotocol.registry/official'];

    const packages: MCPPackage[] | undefined = s.packages?.map(p => ({
        registryType: normalizeRegistryType(p.registryType),
        identifier: p.identifier,
        version: p.version ?? null,
        runtimeHint: normalizeRuntimeHint(p.runtimeHint),
        transport: p.transport,
        runtimeArguments: p.runtimeArguments,
        packageArguments: p.packageArguments,
        fileSha256: p.fileSha256,
        environmentVariables: p.environmentVariables,
    }));

    const remotes: MCPRemote[] | undefined = s.remotes?.filter(r => !isDeadEndpoint(r.url)).map(r => ({
        type: normalizeTransportType(r.type),
        url: r.url ?? null,
        headers: r.headers,
    }));

    // The registry only confirms namespace verification (DNS or GitHub OAuth)
    // for active entries; deleted/deprecated still count as published-and-
    // verified at some point, so we flag any record reaching us as verified.
    const namespaceVerified = !!official && official.status !== 'deleted';
    const subfolder = s.repository?.subfolder?.trim();

    return {
        id: s.name,
        name: s.title || s.name,
        description: s.description ?? null,
        version: s.version ?? null,
        repository: s.repository
            ? { url: s.repository.url, source: s.repository.source ?? 'github' }
            : null,
        websiteUrl: s.websiteUrl ?? null,
        packages,
        remotes,
        // The registry doesn't enumerate capabilities (those come from the
        // server at runtime); leave undefined unless enriched.
        capabilities: undefined,
        source: 'mcp-registry',
        publishedAt: official?.publishedAt ?? null,
        updatedAt: official?.updatedAt ?? null,
        namespaceVerified,
        imageVerified: false,
        directoryVerified: false,
        // The registry has no licence field.
        license: UNKNOWN_LICENSE,
        tags: [],
        downloads: null,
        isFavorite: false,
        editedFields: [],
        // The folder keeps servers from one monorepo apart when records are matched (utils/mcpMatch.ts).
        _meta: { ...sanitizeMeta(raw._meta), ...(subfolder ? { 'mcp-registry': { subfolder } } : {}) },
    };
}

export interface FetchOptions {
    /** Cap on servers returned, across pages. Default: 10,000. */
    maxServers?: number;
    /** Per-page size hint (capped at 100 by the registry). */
    pageSize?: number;
    /** Optional callback after each page; useful for streaming UI updates. */
    onPage?: (servers: MCPServer[], pageIndex: number) => void;
    /** Optional abort signal for cancellation mid-pagination. */
    abortSignal?: AbortSignal;
    /** ISO date: only servers updated since then (the registry's `updated_since` filter). */
    updatedSince?: string;
}

export interface RegistryResult {
    servers: MCPServer[];
    /**
     * False when a cap stopped the pull before the last page. The sync cursor must then stay
     * where it is, or the rest is never fetched.
     */
    complete: boolean;
    warnings: string[];
}

/**
 * Fetches the latest version of every server in the official registry. Pages follow
 * `metadata.nextCursor`. Entries deleted from the registry are left out; the registry includes
 * them whenever `updated_since` is sent.
 */
export async function fetchOfficialMCPRegistry(options: FetchOptions = {}): Promise<RegistryResult> {
    const signal = options.abortSignal;
    const pageSize = Math.min(options.pageSize ?? PAGE_SIZE, 100);
    const maxServers = options.maxServers ?? MAX_SERVERS;

    const servers: MCPServer[] = [];
    let cursor: string | undefined;
    let complete = false;

    for (let pageIndex = 0; pageIndex < MAX_PAGES && servers.length < maxServers; pageIndex++) {
        const params = new URLSearchParams({ limit: String(pageSize), version: 'latest' });
        if (cursor) params.set('cursor', cursor);
        if (options.updatedSince) params.set('updated_since', options.updatedSince);

        const data = await withRateLimitRetry(
            () => fetchSourceJson<RegistryResponse>(`${REGISTRY_BASE}/v0/servers?${params}`, { signal }), signal);
        const rows = requireList<RawRegistryEntry>(data?.servers, 'The MCP registry');
        const page = rows
            .filter(row => row._meta?.['io.modelcontextprotocol.registry/official']?.status !== 'deleted')
            .map(mapRegistryEntryToMCPServer);
        const room = maxServers - servers.length;
        const kept = page.slice(0, room);
        servers.push(...kept);
        options.onPage?.(kept, pageIndex);

        cursor = data.metadata?.nextCursor || undefined;
        if (!cursor) {
            complete = page.length <= room;
            break;
        }
    }

    return {
        servers,
        complete,
        warnings: complete ? [] : [`The MCP registry holds more than the ${servers.length} servers read in one sync, so the list is not complete.`],
    };
}
