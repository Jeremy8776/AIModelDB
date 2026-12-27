/**
 * GitHub Topics MCP fetcher.
 *
 * Searches repositories tagged with `mcp-server` or `modelcontextprotocol`.
 * Useful for catching servers that haven't (yet) been listed in the official
 * registry — typically community work or unofficial implementations.
 *
 * GitHub search API returns ~1000 matches max per query. We fetch the most
 * recently updated batch — fresh, less spammy than star-sorted.
 */

import { MCPServer } from '../../../../types';
import { licenseInfoFrom } from '../../utils/license-utils';
import { trackParts } from '../../utils/source-result';
import { GitHubRepo, searchGitHubRepos } from './_shared';

const TOPIC_QUERIES = [
    'topic:mcp-server',
    'topic:modelcontextprotocol',
    'topic:model-context-protocol',
];

export function repoToMCPServer(repo: GitHubRepo): MCPServer {
    const owner = repo.owner?.login ?? repo.full_name.split('/')[0] ?? 'unknown';
    const repoName = repo.name || repo.full_name.split('/')[1] || 'unknown';
    const id = `io.github.${owner}/${repoName}`.toLowerCase();

    return {
        id,
        name: repoName,
        description: repo.description ?? null,
        version: null,
        repository: { url: repo.html_url, source: 'github' },
        websiteUrl: repo.homepage ?? null,
        packages: undefined,
        remotes: undefined,
        capabilities: undefined,
        source: 'github-topics',
        publishedAt: repo.created_at ?? null,
        updatedAt: repo.pushed_at ?? null,
        namespaceVerified: false,
        imageVerified: false,
        directoryVerified: false,
        license: licenseInfoFrom(repo.license?.spdx_id || repo.license?.name),
        tags: repo.topics ?? [],
        downloads: repo.stargazers_count ?? null,
        isFavorite: false,
        editedFields: [],
        _meta: {
            'io.github': {
                full_name: repo.full_name,
                stars: repo.stargazers_count,
                homepage: repo.homepage,
            },
        },
    };
}

export interface GitHubTopicsFetchOptions {
    /** Optional GitHub PAT — without it you're limited to 60 req/hr. */
    gitHubToken?: string;
    /** Called with the merged batch of servers found across all topic queries. */
    onPage?: (servers: MCPServer[]) => void;
    /** Told what is missing when only part of the source could be read. */
    onWarning?: (message: string) => void;
    abortSignal?: AbortSignal;
}

/**
 * Search GitHub for repositories tagged with MCP-related topics. Deduped by
 * `owner/repo` before returning so multi-topic repos appear once.
 */
export async function fetchMCPServersFromGitHubTopics(
    options: GitHubTopicsFetchOptions = {}
): Promise<MCPServer[]> {
    const seen = new Map<string, MCPServer>();

    const parts = trackParts();
    for (const query of TOPIC_QUERIES) {
        const repos = await parts.attempt(() => searchGitHubRepos(query, options.gitHubToken, options.abortSignal));
        for (const repo of repos || []) {
            const server = repoToMCPServer(repo);
            if (!seen.has(server.id)) seen.set(server.id, server);
        }
    }

    const all = Array.from(seen.values());
    parts.finish(all.length).forEach(warning => options.onWarning?.(warning));
    if (options.onPage && all.length > 0) options.onPage(all);
    return all;
}
