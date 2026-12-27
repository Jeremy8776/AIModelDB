/**
 * Docker MCP Catalog fetcher.
 *
 * Source: https://desktop.docker.com/mcp/catalog/v3/catalog.json, the list Docker Desktop reads
 * and the published form of github.com/docker/mcp-registry (public, no key).
 * Shape: { registry: { <name>: { type: "server" | "remote" | "poci", title, description, image,
 *         source, upstream, remote: { transport_type, url, headers }, secrets: [{ env }],
 *         metadata: { pulls, category, tags, license, owner } } } }.
 *
 * Images under `mcp/` are built and signed by Docker, which is what `imageVerified` means.
 * Other images are the publisher's own. Ids are shared with docker-hub.ts through the image name.
 */

import { MCPPackage, MCPRemote, MCPServer } from '../../../../types';
import { licenseInfoFrom } from '../../utils/license-utils';
import { fetchSourceJson } from '../../utils/source-http';

export const DOCKER_CATALOG_URL = 'https://desktop.docker.com/mcp/catalog/v3/catalog.json';
const SOURCE_KEY = 'docker';

export interface DockerCatalogEntry {
    type?: string;
    title?: string;
    description?: string;
    dateAdded?: string;
    image?: string;
    source?: string;
    upstream?: string;
    remote?: { transport_type?: string; url?: string; headers?: Record<string, string> };
    secrets?: { name?: string; env?: string; description?: string }[] | null;
    tools?: unknown[] | null;
    metadata?: { pulls?: number; category?: string; tags?: string[]; license?: string; owner?: string };
}

/** "mcp/brave-search@sha256:..." -> "mcp/brave-search" */
export const imageName = (image?: string): string => (image || '').replace(/@sha256:.*$/, '').replace(/:[^/:]+$/, '');

export const dockerServerId = (name: string): string => `com.docker/${name}`.toLowerCase();

/** "https://github.com/a/b/tree/<ref>/dir" -> "https://github.com/a/b" */
function repositoryUrl(entry: DockerCatalogEntry): string | null {
    const url = entry.upstream || entry.source;
    return url?.match(/^https:\/\/github\.com\/[^/]+\/[^/#?]+/)?.[0].replace(/\.git$/, '') ?? null;
}

function remoteType(raw?: string): MCPRemote['type'] {
    return raw === 'sse' || raw === 'websocket' ? raw : 'streamable-http';
}

export function mapDockerEntry(name: string, entry: DockerCatalogEntry): MCPServer {
    const image = imageName(entry.image);
    const repo = repositoryUrl(entry);
    const meta = entry.metadata || {};
    const environmentVariables: MCPPackage['environmentVariables'] = (entry.secrets || [])
        .filter(secret => secret?.env)
        .map(secret => ({ name: secret.env!, description: secret.description, isRequired: true, isSecret: true }));

    return {
        id: dockerServerId(image.startsWith('mcp/') ? image : `mcp/${name}`),
        name: entry.title || name,
        description: entry.description ?? null,
        version: null,
        repository: repo ? { url: repo, source: 'github' } : null,
        websiteUrl: `https://hub.docker.com/mcp/server/${encodeURIComponent(name)}/overview`,
        packages: image ? [{
            registryType: 'oci', identifier: image, version: null, runtimeHint: 'docker', transport: { type: 'stdio' },
            environmentVariables: environmentVariables.length ? environmentVariables : undefined,
        }] : undefined,
        remotes: entry.remote?.url ? [{
            type: remoteType(entry.remote.transport_type),
            url: entry.remote.url,
            headers: Object.keys(entry.remote.headers || {}).map(header => ({ name: header, isRequired: true, isSecret: true })),
        }] : undefined,
        capabilities: entry.tools?.length ? ['tools'] : undefined,
        source: SOURCE_KEY,
        publishedAt: entry.dateAdded ?? null,
        updatedAt: null,
        namespaceVerified: false,
        imageVerified: image.startsWith('mcp/'),
        directoryVerified: true,
        license: licenseInfoFrom(meta.license),
        tags: Array.from(new Set([...(meta.category ? [meta.category] : []), ...(meta.tags || []), ...(entry.type === 'remote' ? ['remote'] : [])])),
        downloads: meta.pulls ?? null,
        isFavorite: false,
        editedFields: [],
        _meta: { 'com.docker': { name, type: entry.type, owner: meta.owner, source: entry.source, toolCount: entry.tools?.length } },
    };
}

export async function fetchMCPServersFromDockerCatalog(options: { abortSignal?: AbortSignal } = {}): Promise<MCPServer[]> {
    const data = await fetchSourceJson<{ registry?: Record<string, DockerCatalogEntry> }>(DOCKER_CATALOG_URL, { signal: options.abortSignal });
    if (!data?.registry || typeof data.registry !== 'object') throw new Error('The Docker MCP catalog answered in a format this app does not know.');
    return Object.entries(data.registry).filter(([, entry]) => entry).map(([name, entry]) => mapDockerEntry(name, entry));
}
