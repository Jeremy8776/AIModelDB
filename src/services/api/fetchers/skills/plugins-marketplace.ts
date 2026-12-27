/**
 * Anthropic official plugins marketplace fetcher.
 *
 * Source: github.com/anthropics/claude-plugins-official/.claude-plugin/marketplace.json
 * A single JSON file (~200 entries) — no auth, no pagination. Each entry is a
 * Claude Code plugin that may bundle skills, commands, and MCP connectors.
 *
 * We map each plugin to our canonical Skill record (type: "plugin").
 */

import { Skill } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';
import { gitHubOwnerRepo } from '../mcp/_shared';
import { withPluginLicenses } from './license-lookup';

const REPO_OWNER = 'anthropics';
const REPO_NAME = 'claude-plugins-official';
const MARKETPLACE_URL =
    'https://raw.githubusercontent.com/anthropics/claude-plugins-official/main/.claude-plugin/marketplace.json';

interface RawPluginSource {
    source?: string;          // 'git-subdir' | 'git' | 'local'
    url?: string;             // e.g. 'https://github.com/auth0/agent-skills.git'
    path?: string;            // subdir within the repo
    ref?: string;
    sha?: string;
}

interface RawPlugin {
    name: string;
    displayName?: string;
    description?: string;
    category?: string;
    author?: { name?: string; email?: string; url?: string };
    version?: string;
    /** A path in the marketplace repository ("./plugins/x"), or another repository. */
    source?: string | RawPluginSource;
    homepage?: string;
    tags?: string[];
    keywords?: string[];
    skills?: string[];        // file paths to bundled skills
    lspServers?: Record<string, unknown>;
    strict?: boolean;
}

interface MarketplaceResponse {
    name?: string;
    description?: string;
    owner?: { name?: string; email?: string };
    plugins: RawPlugin[];
}

/**
 * Map a raw marketplace plugin to our canonical Skill record.
 */
export function mapPluginToSkill(raw: RawPlugin): Skill {
    const external = typeof raw.source === 'object' ? raw.source : undefined;
    const repo = gitHubOwnerRepo(external?.url);
    const ownPath = typeof raw.source === 'string' ? raw.source.replace(/^\.\//, '').replace(/\/$/, '') : undefined;

    // capabilities: surface what the plugin bundles
    const capabilities: string[] = [];
    if (raw.skills && raw.skills.length) capabilities.push(`${raw.skills.length} skill${raw.skills.length === 1 ? '' : 's'}`);
    if (raw.lspServers && Object.keys(raw.lspServers).length) capabilities.push('lsp');

    return {
        id: `claude-plugins-official/${raw.name}`,
        name: raw.displayName || raw.name,
        description: raw.description ?? null,
        type: 'plugin',
        origin: 'anthropic-official',
        family: raw.category ?? null,
        triggers: undefined,
        capabilities: capabilities.length ? capabilities : undefined,
        install_command: `/plugin install ${raw.name}@claude-plugins-official`,
        source: 'claude-plugins-official',
        source_repo: repo
            ? { owner: repo.owner, repo: repo.repo, path: external?.path ?? '', sha: external?.sha }
            : ownPath ? { owner: REPO_OWNER, repo: REPO_NAME, path: ownPath } : null,
        redistributable: 'metadata-only',
        // The manifest does not state it. See license-lookup.
        license: UNKNOWN_LICENSE,
        tags: raw.keywords || raw.tags || [],
        updated_at: null,
        isFavorite: false,
        editedFields: [],
        _meta: {
            author: raw.author,
            version: raw.version,
            homepage: raw.homepage,
            sourceType: external?.source,
        },
    };
}

export interface FetchSkillsOptions {
    abortSignal?: AbortSignal;
    onPage?: (skills: Skill[], pageIndex: number) => void;
}

/**
 * Fetch all plugins from the official marketplace and map to Skill records.
 * One request for the list, then the licence files. onPage fires once for UI-progress parity with MCP.
 */
export async function fetchOfficialPluginsMarketplace(
    options: FetchSkillsOptions = {}
): Promise<Skill[]> {
    const data = await fetchSourceJson<MarketplaceResponse>(MARKETPLACE_URL, { signal: options.abortSignal });
    const plugins = requireList<RawPlugin>(data?.plugins, 'The Claude plugin list');
    const skills = await withPluginLicenses(plugins.map(mapPluginToSkill), `${REPO_OWNER}/${REPO_NAME}`, options.abortSignal);
    if (options.onPage) options.onPage(skills, 0);
    return skills;
}
