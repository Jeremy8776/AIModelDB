import { Model } from '../../../types';
import type { SyncResult } from '../../sync/SyncTypes';
import { cleanId } from '../../../utils/format';
import { determineDomainFromTopics, licenseInfoFrom } from '../utils';
import { fetchSourceJson } from '../utils/source-http';
import { requireList, toSyncResult } from '../utils/source-result';

interface RawRepo {
    name: string;
    html_url: string;
    description?: string | null;
    owner?: { login?: string } | null;
    topics?: string[];
    license?: { spdx_id?: string | null; name?: string | null } | null;
    stargazers_count?: number;
    forks_count?: number;
    open_issues_count?: number;
    updated_at?: string;
    created_at?: string;
}

/** Tools, servers and frameworks that match the search but are not models. */
function isToolNotModel(repo: RawRepo): boolean {
    const topics = (repo.topics || []).join(' ').toLowerCase();
    const description = (repo.description || '').toLowerCase();
    return topics.includes('inference-engine') ||
        topics.includes('inference-server') ||
        description.includes('inference server') ||
        description.includes('inference engine') ||
        description.includes('deployment') ||
        (description.includes('framework') && !description.includes('model')) ||
        repo.name.toLowerCase().includes('inference');
}

export function mapPopularRepo(repo: RawRepo): Model {
    const spdx = repo.license?.spdx_id;
    return {
        id: cleanId(repo.name),
        name: repo.name,
        provider: repo.owner?.login || 'GitHub',
        domain: determineDomainFromTopics(repo.topics || []),
        source: 'GitHub',
        url: repo.html_url,
        repo: repo.html_url,
        // NOASSERTION: GitHub found a licence file but could not name it.
        license: licenseInfoFrom(spdx && spdx !== 'NOASSERTION' ? spdx : repo.license?.name),
        downloads: repo.stargazers_count,
        updated_at: repo.updated_at,
        release_date: repo.created_at,
        tags: repo.topics || [],
        hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
        analytics: {
            stars: repo.stargazers_count ?? 0,
            forks: repo.forks_count ?? 0,
            issues: repo.open_issues_count ?? 0,
        },
    };
}

/**
 * Fetches popular generative AI repositories from GitHub API
 * @param limit Number of repositories to fetch
 * @param gitHubToken Optional GitHub personal access token for higher rate limits
 */
export async function fetchPopularGenerativeRepos(limit = 30, gitHubToken?: string, abortSignal?: AbortSignal): Promise<SyncResult> {
    const query = encodeURIComponent('machine-learning OR deep-learning OR AI OR llm OR stable-diffusion OR text-generation');
    const data = await fetchSourceJson<{ items?: unknown }>(
        `https://api.github.com/search/repositories?q=${query}+stars:>50+language:python&sort=stars&order=desc&per_page=${limit}`,
        {
            headers: {
                Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
                'User-Agent': 'ai-model-db-pro',
                ...(gitHubToken ? { Authorization: `Bearer ${gitHubToken}` } : {}),
            },
            signal: abortSignal,
        }
    );
    return toSyncResult(requireList<RawRepo>(data?.items, 'GitHub').filter(repo => !isToolNotModel(repo)).map(mapPopularRepo));
}
