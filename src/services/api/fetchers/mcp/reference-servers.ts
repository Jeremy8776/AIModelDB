/**
 * MCP reference servers fetcher.
 *
 * Source: the `src/` folder of github.com/modelcontextprotocol/servers, read
 * through the GitHub contents API (public; the optional GitHub token only
 * raises the rate limit). Each sub-folder is one reference server.
 *
 * These are maintained by the MCP steering group, so they are tagged
 * `reference` and `official`.
 */

import { MCPServer } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';
import { gitHubApiUrl, gitHubHeaders } from './_shared';

const OWNER = 'modelcontextprotocol';
const REPO = 'servers';

export interface GitHubContentEntry {
    name: string;
    path: string;
    type: string;                    // "dir" | "file"
    html_url?: string;
    sha?: string;
}

export function mapReferenceServer(entry: GitHubContentEntry): MCPServer {
    const url = entry.html_url || `https://github.com/${OWNER}/${REPO}/tree/main/${entry.path}`;
    return {
        // Not the bare repo id: seven servers share one repository.
        id: `io.github.${OWNER}/${REPO}-${entry.name}`.toLowerCase(),
        name: entry.name,
        description: `Reference MCP server "${entry.name}" from the official modelcontextprotocol/servers repository.`,
        version: null,
        repository: { url, source: 'github' },
        websiteUrl: url,
        packages: undefined,
        remotes: undefined,
        capabilities: undefined,
        source: 'reference-servers',
        publishedAt: null,
        updatedAt: null,
        namespaceVerified: false,
        imageVerified: false,
        directoryVerified: true,
        license: UNKNOWN_LICENSE,
        tags: ['reference', 'official'],
        downloads: null,
        isFavorite: false,
        editedFields: [],
        _meta: { 'reference-servers': { path: entry.path, sha: entry.sha } },
    };
}

export interface ReferenceServersFetchOptions {
    gitHubToken?: string;
    abortSignal?: AbortSignal;
}

export async function fetchMCPReferenceServers(options: ReferenceServersFetchOptions = {}): Promise<MCPServer[]> {
    const entries = await fetchSourceJson<unknown>(
        gitHubApiUrl(`/repos/${OWNER}/${REPO}/contents/src`),
        { headers: gitHubHeaders(options.gitHubToken), signal: options.abortSignal }
    );
    return requireList<GitHubContentEntry>(entries, 'GitHub').filter(e => e?.type === 'dir' && e.name).map(mapReferenceServer);
}
