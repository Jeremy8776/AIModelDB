/**
 * npm Registry MCP fetcher.
 *
 * Searches the public npm registry for packages matching MCP keywords. Most
 * MCP servers are published under `@modelcontextprotocol/*` or use the
 * `mcp-server` keyword — both surface via the search endpoint without auth.
 *
 * Returns each package as an MCPServer with a pre-filled `packages[]` entry
 * so the user gets `npx -y <id>` for free in the Quick Start panel.
 */

import { MCPServer, MCPPackage } from '../../../../types';
import { licenseInfoFrom } from '../../utils/license-utils';
import { fetchSourceJson } from '../../utils/source-http';
import { requireList, trackParts } from '../../utils/source-result';

const NPM_SEARCH_URL = 'https://registry.npmjs.org/-/v1/search';
const QUERIES = [
    'keywords:mcp-server',
    'keywords:modelcontextprotocol',
    '@modelcontextprotocol',
];

interface NpmSearchObject {
    package: {
        name: string;
        version?: string;
        description?: string;
        keywords?: string[];
        date?: string;
        links?: {
            npm?: string;
            homepage?: string;
            repository?: string;
        };
        author?: { name?: string };
        publisher?: { username?: string };
        maintainers?: Array<{ username?: string }>;
        license?: string;
    };
    score?: { final?: number };
}

/** One page of up to 250 hits, npm's limit per page. That is plenty for these searches. */
async function searchNpm(query: string, signal?: AbortSignal): Promise<NpmSearchObject[]> {
    const data = await fetchSourceJson<{ objects?: unknown }>(`${NPM_SEARCH_URL}?text=${encodeURIComponent(query)}&size=250&from=0`, { signal });
    return requireList<NpmSearchObject>(data?.objects, 'npm search');
}

export function npmObjectToMCPServer(obj: NpmSearchObject): MCPServer {
    const p = obj.package;
    const owner = (p.publisher?.username || p.maintainers?.[0]?.username || 'npm').toLowerCase();
    const cleanName = p.name.replace(/^@/, '').replace(/\//g, '-');
    const id = `io.npm.${owner}/${cleanName}`.toLowerCase();

    const pkg: MCPPackage = {
        registryType: 'npm',
        identifier: p.name,
        version: p.version ?? null,
        runtimeHint: 'node',
        transport: { type: 'stdio' },
    };

    return {
        id,
        name: p.name,
        description: p.description ?? null,
        version: p.version ?? null,
        repository: p.links?.repository
            ? { url: p.links.repository, source: 'github' }
            : null,
        websiteUrl: p.links?.homepage ?? null,
        packages: [pkg],
        remotes: undefined,
        capabilities: undefined,
        source: 'npm',
        publishedAt: null,
        updatedAt: p.date ?? null,
        namespaceVerified: false,
        imageVerified: false,
        directoryVerified: false,
        // Old packages may hold an object here.
        license: licenseInfoFrom(typeof p.license === 'string' ? p.license : null),
        tags: p.keywords ?? [],
        downloads: null,
        isFavorite: false,
        editedFields: [],
        _meta: {
            'io.npm': {
                npmUrl: p.links?.npm,
                score: obj.score?.final,
            },
        },
    };
}

export interface NpmFetchOptions {
    /** Cap on total packages returned across queries. Default 500. */
    maxPackages?: number;
    /** Told what is missing when only part of the source could be read. */
    onWarning?: (message: string) => void;
    abortSignal?: AbortSignal;
}

/**
 * Run the npm searches in parallel, dedupe by package name, and map each hit
 * to an MCPServer record.
 */
export async function fetchMCPServersFromNpm(
    options: NpmFetchOptions = {}
): Promise<MCPServer[]> {
    const maxPackages = options.maxPackages ?? 500;
    const seen = new Map<string, MCPServer>();

    const parts = trackParts();
    const results = await Promise.all(QUERIES.map(query => parts.attempt(() => searchNpm(query, options.abortSignal))));
    for (const objects of results) {
        for (const obj of objects || []) {
            if (seen.size >= maxPackages) break;
            const server = npmObjectToMCPServer(obj);
            if (!seen.has(server.id)) {
                seen.set(server.id, server);
            }
        }
    }

    parts.finish(seen.size).forEach(warning => options.onWarning?.(warning));
    return Array.from(seen.values());
}
