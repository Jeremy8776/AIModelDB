/**
 * crates.io MCP fetcher.
 *
 * Source: https://crates.io/api/v1/crates (public, no key; crates.io asks for
 * a descriptive User-Agent, which the Electron proxy forwards).
 * Shape: { crates: [{ name, description, repository, homepage, downloads,
 *         newest_version, updated_at, created_at, keywords }], meta: { total } }.
 *
 * A text search for "mcp" also matches unrelated crates, so a crate is kept
 * only when its name or description names MCP explicitly.
 */

import { MCPPackage, MCPServer } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson } from '../../utils/source-http';
import { requireList, trackParts } from '../../utils/source-result';

const CRATES_URL = 'https://crates.io/api/v1/crates';
const QUERIES = ['q=mcp-server', 'keyword=mcp-server', 'keyword=mcp', 'keyword=model-context-protocol'];
const PER_PAGE = 100;
const MCP_PATTERN = /(\bmcp\b|model[- ]context[- ]protocol)/i;

export interface CratesIoCrate {
    name: string;
    description?: string | null;
    repository?: string | null;
    homepage?: string | null;
    documentation?: string | null;
    downloads?: number;
    newest_version?: string | null;
    max_stable_version?: string | null;
    updated_at?: string | null;
    created_at?: string | null;
    keywords?: string[] | null;
}

export function isMCPCrate(crate: CratesIoCrate): boolean {
    return MCP_PATTERN.test(crate.name.replace(/[_-]/g, ' ')) || MCP_PATTERN.test(crate.description || '');
}

export function mapCrateToMCPServer(crate: CratesIoCrate): MCPServer {
    const version = crate.max_stable_version || crate.newest_version || null;
    const pkg: MCPPackage = {
        // shortcut: MCPPackage has no "cargo" registry type yet, add one when
        // the Quick Start panel learns `cargo install`.
        registryType: 'other',
        identifier: crate.name,
        version,
        runtimeHint: 'binary',
        transport: { type: 'stdio' },
    };

    return {
        // Own namespace, never the repository's id: the repository field is the
        // publisher's claim (see SELF_DECLARED_MCP_SOURCES in entityMerge).
        id: `io.crates/${crate.name}`.toLowerCase(),
        name: crate.name,
        description: crate.description?.trim() || null,
        version,
        repository: crate.repository ? { url: crate.repository, source: /github\.com/i.test(crate.repository) ? 'github' : 'other' } : null,
        websiteUrl: crate.homepage || `https://crates.io/crates/${crate.name}`,
        packages: [pkg],
        remotes: undefined,
        capabilities: undefined,
        source: 'crates',
        publishedAt: crate.created_at ?? null,
        updatedAt: crate.updated_at ?? null,
        namespaceVerified: false,
        imageVerified: false,
        directoryVerified: false,
        license: UNKNOWN_LICENSE,
        tags: ['rust', ...(crate.keywords || [])],
        downloads: crate.downloads ?? null,
        isFavorite: false,
        editedFields: [],
        _meta: {
            'io.crates': {
                cratesUrl: `https://crates.io/crates/${crate.name}`,
                install: `cargo install ${crate.name}`,
                documentation: crate.documentation,
            },
        },
    };
}

export interface CratesFetchOptions {
    /** Cap on crates returned across queries. Default 400. */
    maxCrates?: number;
    /** Told what is missing when only part of the source could be read. */
    onWarning?: (message: string) => void;
    abortSignal?: AbortSignal;
}

export async function fetchMCPServersFromCrates(options: CratesFetchOptions = {}): Promise<MCPServer[]> {
    const maxCrates = options.maxCrates ?? 400;
    const seen = new Map<string, MCPServer>();
    const headers = { 'User-Agent': 'ai-model-db-pro' };
    const parts = trackParts();

    for (const query of QUERIES) {
        if (seen.size >= maxCrates) break;
        const crates = await parts.attempt(async () => {
            const url = `${CRATES_URL}?${query}&per_page=${PER_PAGE}&sort=downloads`;
            const data = await fetchSourceJson<{ crates?: unknown }>(url, { headers, signal: options.abortSignal });
            return requireList<CratesIoCrate>(data?.crates, 'crates.io');
        });
        for (const crate of crates || []) {
            if (seen.size >= maxCrates) break;
            if (!crate?.name || seen.has(crate.name) || !isMCPCrate(crate)) continue;
            seen.set(crate.name, mapCrateToMCPServer(crate));
        }
    }
    parts.finish(seen.size).forEach(warning => options.onWarning?.(warning));

    return Array.from(seen.values());
}
