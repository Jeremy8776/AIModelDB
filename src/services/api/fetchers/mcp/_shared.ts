/**
 * Shared helpers for the MCP directory fetchers.
 *
 * Identity rule: when a server has a GitHub repository, its id is
 * `io.github.<owner>/<repo>` (lower case). Every source uses the same id, so
 * the same server from two directories merges into one record.
 */

import { fetchSourceJson, withRateLimitRetry } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';

/** Extract `owner/repo` from a GitHub URL, else null. */
export function gitHubOwnerRepo(url?: string | null): { owner: string; repo: string } | null {
    if (!url) return null;
    const m = url.match(/github\.com[/:]([^/]+)\/([^/#?]+)/i);
    if (!m) return null;
    const repo = m[2].replace(/\.git$/i, '');
    if (!m[1] || !repo) return null;
    return { owner: m[1], repo };
}

/** Canonical MCP server id for a GitHub repository URL, else null. */
export function gitHubServerId(url?: string | null): string | null {
    const parsed = gitHubOwnerRepo(url);
    return parsed ? `io.github.${parsed.owner}/${parsed.repo}`.toLowerCase() : null;
}

/** GitHub REST URL. source-http sends it through the dev/web proxy where there is one. */
export const gitHubApiUrl = (path: string): string => `https://api.github.com${path}`;

export function gitHubHeaders(token?: string): Record<string, string> {
    const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
}

/** A repository, as the GitHub search returns it. */
export interface GitHubRepo {
    full_name: string;
    name: string;
    description?: string | null;
    html_url: string;
    homepage?: string | null;
    pushed_at?: string;
    created_at?: string;
    stargazers_count?: number;
    topics?: string[];
    license?: { spdx_id?: string | null; name?: string | null } | null;
    owner?: { login?: string };
}

/** Under this a repository is mostly an empty experiment: half of a topic's latest pushes have one star or none. */
const MIN_STARS = 10;

/** The 100 most starred repositories for a search. */
export async function searchGitHubRepos(query: string, token?: string, signal?: AbortSignal): Promise<GitHubRepo[]> {
    // Without a token GitHub allows ten searches a minute, and a sync of everything needs nine.
    const data = await withRateLimitRetry(() => fetchSourceJson<{ items?: unknown }>(
        gitHubApiUrl(`/search/repositories?q=${encodeURIComponent(`${query} stars:>=${MIN_STARS}`)}&sort=stars&order=desc&per_page=100`),
        { headers: gitHubHeaders(token), signal }
    ), signal);
    return requireList<GitHubRepo>(data?.items, 'GitHub search');
}
