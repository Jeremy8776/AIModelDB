/**
 * Cowork (knowledge-work) plugins marketplace fetcher.
 *
 * Source: github.com/anthropics/knowledge-work-plugins/.claude-plugin/marketplace.json
 * Same shape as anthropics/claude-plugins-official — a single JSON file, no auth,
 * no pagination. Each entry bundles the skills, connectors, slash commands and
 * sub-agents for a knowledge-work role (sales, legal, data, marketing, …).
 *
 * We map each plugin to a canonical Skill (type: "plugin", origin:
 * "cowork-official"). `source` is left to the bundle directory ("./sales") or a
 * git URL for partner plugins.
 */

import { Skill } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';
import { gitHubOwnerRepo } from '../mcp/_shared';
import { latestCommitDate } from './_shared';
import { withPluginLicenses } from './license-lookup';

const SOURCE_KEY = 'cowork-plugins';
const REPO_OWNER = 'anthropics';
const REPO_NAME = 'knowledge-work-plugins';
const MARKETPLACE_URL =
    'https://raw.githubusercontent.com/anthropics/knowledge-work-plugins/main/.claude-plugin/marketplace.json';

interface RawPluginSourceObject {
    source?: string;
    url?: string;
    path?: string;
    ref?: string;
    sha?: string;
}

interface RawCoworkPlugin {
    name: string;
    displayName?: string;
    description?: string;
    category?: string;
    author?: { name?: string; email?: string; url?: string };
    version?: string;
    source?: string | RawPluginSourceObject;   // "./sales" OR a git-subdir object
    homepage?: string;
    tags?: string[];
    keywords?: string[];
    skills?: string[];
    strict?: boolean;
}

interface CoworkMarketplaceResponse {
    name?: string;
    description?: string;
    owner?: { name?: string; email?: string };
    metadata?: { description?: string; version?: string };
    plugins: RawCoworkPlugin[];
}

/**
 * Map a raw knowledge-work-plugins entry to our canonical Skill record.
 * Exported pure for unit testing.
 */
export function mapCoworkPluginToSkill(
    raw: RawCoworkPlugin,
    updatedAt: string | null = null
): Skill {
    // `source` is usually a string path within this repo; partner plugins use a
    // git-subdir object. Resolve the source_repo from whichever shape we get.
    let sourceRepo: Skill['source_repo'];
    let sourceType: string | undefined;
    if (typeof raw.source === 'object' && raw.source) {
        const repo = gitHubOwnerRepo(raw.source.url);
        sourceType = raw.source.source;
        sourceRepo = repo
            ? { owner: repo.owner, repo: repo.repo, path: raw.source.path ?? '', sha: raw.source.sha }
            : { owner: REPO_OWNER, repo: REPO_NAME, path: raw.source.path ?? '' };
    } else {
        const path = typeof raw.source === 'string' ? raw.source.replace(/^\.\//, '').replace(/\/$/, '') : raw.name;
        sourceRepo = { owner: REPO_OWNER, repo: REPO_NAME, path };
    }

    const capabilities: string[] = [];
    if (raw.skills && raw.skills.length) {
        capabilities.push(`${raw.skills.length} skill${raw.skills.length === 1 ? '' : 's'}`);
    }

    return {
        id: `${SOURCE_KEY}/${raw.name}`,
        name: raw.displayName || raw.name,
        description: raw.description ?? null,
        type: 'plugin',
        origin: 'cowork-official',
        family: raw.category ?? null,
        triggers: undefined,
        capabilities: capabilities.length ? capabilities : undefined,
        requires: { runtimes: ['claude-ai', 'claude-code'] },
        install_command: `/plugin install ${raw.name}@${REPO_NAME}`,
        source: SOURCE_KEY,
        source_repo: sourceRepo,
        redistributable: 'metadata-only',
        // The manifest does not state it. See license-lookup.
        license: UNKNOWN_LICENSE,
        tags: raw.keywords || raw.tags || [],
        updated_at: updatedAt,
        isFavorite: false,
        editedFields: [],
        _meta: {
            [SOURCE_KEY]: {
                author: raw.author,
                version: raw.version,
                homepage: raw.homepage,
                sourceType,
            },
        },
    };
}

export interface FetchCoworkPluginsOptions {
    abortSignal?: AbortSignal;
    onPage?: (skills: Skill[], pageIndex: number) => void;
}

/**
 * Fetch all knowledge-work (Cowork) plugins from the public marketplace and map
 * to Skill records. One manifest request, a commit date and the licence files.
 */
export async function fetchCoworkPlugins(
    options: FetchCoworkPluginsOptions = {}
): Promise<Skill[]> {
    const signal = options.abortSignal;
    const data = await fetchSourceJson<CoworkMarketplaceResponse>(MARKETPLACE_URL, { signal });
    const plugins = requireList<RawCoworkPlugin>(data?.plugins, 'The Cowork plugin list');
    const updatedAt = await latestCommitDate(REPO_OWNER, REPO_NAME, signal);
    const skills = await withPluginLicenses(plugins.map(p => mapCoworkPluginToSkill(p, updatedAt)), `${REPO_OWNER}/${REPO_NAME}`, signal);
    if (options.onPage) options.onPage(skills, 0);
    return skills;
}
