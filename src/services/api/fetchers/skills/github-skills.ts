/**
 * GitHub Topics Skills fetcher.
 *
 * Searches repositories tagged with Claude Code / agent skill topics. Catches
 * community SKILL.md collections that aren't published to any curated registry.
 *
 * Mirrors the MCP github-topics fetcher: uses the GitHub repo search API,
 * reuses the optional `gitHubToken` from settings for rate limits, and degrades
 * gracefully to the unauthenticated 60 req/hr tier when no token is present.
 *
 * GitHub repos are user-submitted, so origin is "community-curated" and the
 * license is whatever the repo declares (often unknown). We map each repo to a
 * Skill (type: "skill") keyed by `owner/repo`, with `updated_at` from the repo's
 * last push so the Release Date column has real dates.
 */

import { Skill, SkillRuntime, SkillType } from '../../../../types';
import { licenseInfoFrom } from '../../utils/license-utils';
import { trackParts } from '../../utils/source-result';
import { GitHubRepo, searchGitHubRepos } from '../mcp/_shared';

const SOURCE_KEY = 'github-skills';

/** What to search for, and how to label the repositories found. */
export interface GitHubSkillProfile {
    sourceKey: string;
    queries: string[];
    type: SkillType;
    runtimes: SkillRuntime[];
}

export const SKILLS_PROFILE: GitHubSkillProfile = {
    sourceKey: SOURCE_KEY,
    queries: ['topic:claude-code-skills', 'topic:claude-skills', 'topic:agent-skills'],
    type: 'skill',
    runtimes: ['claude-code'],
};

/** Repositories of reusable system prompts and personas. */
export const SYSTEM_PROMPTS_PROFILE: GitHubSkillProfile = {
    sourceKey: 'system-prompts-github',
    queries: ['topic:system-prompts', 'topic:system-prompt', 'topic:awesome-prompts'],
    type: 'prompt',
    runtimes: ['generic'],
};

/**
 * Map a GitHub repository to a canonical Skill record.
 * Exported pure for unit testing.
 */
export function mapRepoToSkill(repo: GitHubRepo, profile: GitHubSkillProfile = SKILLS_PROFILE): Skill {
    const owner = repo.owner?.login ?? repo.full_name.split('/')[0] ?? 'unknown';
    const repoName = repo.name || repo.full_name.split('/')[1] || 'unknown';

    return {
        id: `${owner}/${repoName}`.toLowerCase(),
        name: repoName,
        description: repo.description ?? null,
        type: profile.type,
        origin: 'community-curated',
        family: null,
        triggers: undefined,
        capabilities: undefined,
        requires: { runtimes: profile.runtimes },
        install_command: null,
        source: profile.sourceKey,
        source_repo: { owner, repo: repoName, path: '' },
        redistributable: 'metadata-only',
        license: licenseInfoFrom(repo.license?.spdx_id || repo.license?.name),
        tags: repo.topics ?? [],
        updated_at: repo.pushed_at ?? null,
        isFavorite: false,
        editedFields: [],
        _meta: {
            [profile.sourceKey]: {
                full_name: repo.full_name,
                stars: repo.stargazers_count,
                homepage: repo.homepage,
                created_at: repo.created_at,
                html_url: repo.html_url,
            },
        },
    };
}

export interface GitHubSkillsFetchOptions {
    /** Optional GitHub PAT — without it you're limited to 60 req/hr (10 for search). */
    gitHubToken?: string;
    /** Which topics to search and how to label hits. Default: Claude / agent skills. */
    profile?: GitHubSkillProfile;
    /** Called with the merged batch of skills found across all topic queries. */
    onPage?: (skills: Skill[], pageIndex: number) => void;
    /** Told what is missing when only part of the source could be read. */
    onWarning?: (message: string) => void;
    abortSignal?: AbortSignal;
}

/**
 * Search GitHub for repositories tagged with skill-related topics. Deduped by
 * `owner/repo` before returning so multi-topic repos appear once. When some
 * searches fail (for example the search limit without a token) the rest still
 * counts and `onWarning` is told; when all fail it throws.
 */
export async function fetchSkillsFromGitHubTopics(
    options: GitHubSkillsFetchOptions = {}
): Promise<Skill[]> {
    const profile = options.profile ?? SKILLS_PROFILE;
    const seen = new Map<string, Skill>();

    const parts = trackParts();
    for (const query of profile.queries) {
        const repos = await parts.attempt(() => searchGitHubRepos(query, options.gitHubToken, options.abortSignal));
        for (const repo of repos || []) {
            const skill = mapRepoToSkill(repo, profile);
            if (!seen.has(skill.id)) seen.set(skill.id, skill);
        }
    }

    const all = Array.from(seen.values());
    parts.finish(all.length).forEach(warning => options.onWarning?.(warning));
    if (options.onPage && all.length > 0) options.onPage(all, 0);
    return all;
}
