import { Model } from '../../../types';
import { cleanId } from '../../../utils/format';
import { proxyUrl } from '../config';
import { determineType, determineCommercialUse, determineDomainFromTopics } from '../utils';
import { isModelComplete } from '../filtering';

/**
 * Fetches popular generative AI repositories from GitHub API
 * @param limit Number of repositories to fetch
 * @param gitHubToken Optional GitHub personal access token for higher rate limits
 */
export async function fetchPopularGenerativeRepos(limit = 30, gitHubToken?: string): Promise<{ complete: Model[], flagged: Model[] }> {
    console.log(`[GitHub] Fetching popular generative repos (limit: ${limit})...`);

    const complete: Model[] = [];
    const flagged: Model[] = [];

    try {
        const query = encodeURIComponent(
            "machine-learning OR deep-learning OR AI OR llm OR stable-diffusion OR text-generation"
        );
        const url = proxyUrl(
            `/github-api/search/repositories?q=${query}+stars:>50+language:python&sort=stars&order=desc&per_page=${limit}`,
            `https://api.github.com/search/repositories?q=${query}+stars:>50+language:python&sort=stars&order=desc&per_page=${limit}`
        );
        // Use provided token or empty string (no token = lower rate limits)
        const token = gitHubToken || '';
        const response = await fetch(url, {
            headers: {
                'Accept': 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
                'User-Agent': 'ai-model-db-pro',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            }
        });

        if (!response.ok) {
            const text = await response.text();
            console.error(`[GitHub] ERROR: Status ${response.status} ${response.statusText}. Response: ${text}`);
            return { complete: [], flagged: [] };
        }

        const data = await response.json();
        const repos = data.items || [];

        if (!repos.length) {
            console.error('[GitHub] API did not return any repositories:', data);
            return { complete: [], flagged: [] };
        }

        // Map GitHub API response to Model[]
        repos.forEach((repo: any) => {
            // Extract topics to help determine domain
            const topics = repo.topics || [];
            const topicsStr = topics.join(' ').toLowerCase();
            const description = (repo.description || "").toLowerCase();

            // Skip repositories that are likely not actual models but tools, libraries, or inference engines
            if (
                topicsStr.includes('inference-engine') ||
                topicsStr.includes('inference-server') ||
                description.includes('inference server') ||
                description.includes('inference engine') ||
                description.includes('deployment') ||
                (description.includes('framework') && !description.includes('model')) ||
                repo.name.toLowerCase().includes('inference')
            ) {
                return;
            }

            const model: Model = {
                id: cleanId(repo.name),
                name: repo.name,
                provider: repo.owner?.login || "GitHub",
                domain: determineDomainFromTopics(topics),
                source: "GitHub",
                url: repo.html_url,
                repo: repo.html_url,
                license: {
                    name: repo.license?.name || "Unknown",
                    type: determineType(repo.license?.name),
                    commercial_use: determineCommercialUse(repo.license?.name),
                    attribution_required: repo.license?.name?.toLowerCase().includes("attribution"),
                    share_alike: repo.license?.name?.toLowerCase().includes("share-alike"),
                    copyleft: repo.license?.name?.toLowerCase().includes("gpl")
                },
                downloads: repo.stargazers_count,
                updated_at: repo.updated_at,
                release_date: repo.created_at,
                tags: topics,
                hosting: {
                    weights_available: true,
                    api_available: false,
                    on_premise_friendly: true
                },
                analytics: {
                    stars: repo.stargazers_count,
                    forks: repo.forks_count,
                    issues: repo.open_issues_count
                }
            };

            if (isModelComplete(model)) {
                complete.push(model);
            } else {
                flagged.push(model);
            }
        });

        return { complete, flagged };
    } catch (err: any) {
        console.error('[GitHub] Fetch error:', err?.message || err);
        return { complete: [], flagged: [] };
    }
}
