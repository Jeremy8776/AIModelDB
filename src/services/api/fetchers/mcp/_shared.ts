/**
 * Shared helpers for the MCP directory fetchers.
 *
 * Identity rule: when a server has a GitHub repository, its id is
 * `io.github.<owner>/<repo>` (lower case). Every source uses the same id, so
 * the same server from two directories merges into one record.
 */

import { LicenseInfo } from '../../../../types';
import { isElectron } from '../../../../utils/electron';
import { proxyUrl } from '../../config';

export const UNKNOWN_LICENSE: LicenseInfo = {
    name: 'Unknown',
    type: 'Custom',
    commercial_use: true,
    attribution_required: false,
    share_alike: false,
    copyleft: false,
};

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

/** GitHub REST URL: direct in Electron, through the dev/web proxy otherwise. */
export function gitHubApiUrl(path: string): string {
    const full = `https://api.github.com${path}`;
    return isElectron() ? full : proxyUrl(`/github-api${path}`, full);
}

export function gitHubHeaders(token?: string): Record<string, string> {
    const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'ai-model-db-pro',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
}
