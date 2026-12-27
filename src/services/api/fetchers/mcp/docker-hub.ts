/**
 * Docker Hub fetcher for the `mcp` namespace, where Docker publishes its MCP server images.
 *
 * Source: https://hub.docker.com/v2/namespaces/mcp/repositories (public, no key). Without an
 * account Docker Hub gives one page of 100 and refuses the next, so the 100 most pulled are
 * read. docker-catalog.ts has the full list. This source adds images that have left the catalog,
 * and current pull counts. Ids match docker-catalog.ts.
 */

import { MCPServer } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson, withRateLimitRetry } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';
import { dockerServerId } from './docker-catalog';

const LIST_URL = 'https://hub.docker.com/v2/namespaces/mcp/repositories';
const PAGE_SIZE = 100;

export interface DockerHubRepository {
    name: string;
    description?: string | null;
    is_private?: boolean;
    pull_count?: number;
    star_count?: number;
    last_updated?: string | null;
    date_registered?: string | null;
    categories?: { name?: string; slug?: string }[];
}

export function mapDockerHubRepository(raw: DockerHubRepository): MCPServer {
    return {
        id: dockerServerId(`mcp/${raw.name}`),
        name: raw.name,
        description: raw.description || null,
        version: null,
        repository: null,
        websiteUrl: `https://hub.docker.com/r/mcp/${raw.name}`,
        packages: [{ registryType: 'oci', identifier: `mcp/${raw.name}`, version: null, runtimeHint: 'docker', transport: { type: 'stdio' } }],
        remotes: undefined,
        capabilities: undefined,
        source: 'docker-hub-mcp',
        publishedAt: raw.date_registered ?? null,
        updatedAt: raw.last_updated ?? null,
        namespaceVerified: false,
        // The listing does not say whether an image is signed. The catalog does.
        imageVerified: false,
        directoryVerified: false,
        license: UNKNOWN_LICENSE,
        tags: (raw.categories || []).map(category => category?.slug || '').filter(Boolean),
        downloads: raw.pull_count ?? null,
        isFavorite: false,
        editedFields: [],
        _meta: { 'com.docker.hub': { stars: raw.star_count } },
    };
}

export async function fetchMCPServersFromDockerHub(options: { abortSignal?: AbortSignal } = {}): Promise<MCPServer[]> {
    const signal = options.abortSignal;
    const data = await withRateLimitRetry(
        () => fetchSourceJson<{ results?: unknown }>(`${LIST_URL}?page_size=${PAGE_SIZE}&ordering=pull_count`, { signal }), signal);
    return requireList<DockerHubRepository>(data?.results, 'Docker Hub')
        .filter(repo => repo?.name && !repo.is_private)
        .map(mapDockerHubRepository);
}
