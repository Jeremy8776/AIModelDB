/**
 * Rule-file collections hosted as a folder in a GitHub repository.
 *
 * Covers Awesome CursorRules (PatrickJS/awesome-cursorrules, `rules/`) and
 * Cline Rules (cline/prompts, `.clinerules/`). One contents-API call lists the
 * folder, and each file becomes a Skill of type "rule". We index metadata
 * only: the rule body stays on GitHub (redistributable: "metadata-only").
 */

import { LicenseInfo, Skill, SkillRuntime } from '../../../../types';
import { licenseInfoFrom, UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';
import { gitHubApiUrl, gitHubHeaders } from '../mcp/_shared';

export interface RuleDirSource {
    sourceKey: string;
    label: string;
    owner: string;
    repo: string;
    path: string;
    runtime: SkillRuntime;
    license: LicenseInfo;
}

export const CURSOR_RULES_SOURCE: RuleDirSource = {
    sourceKey: 'awesome-cursorrules',
    label: 'Cursor rule',
    owner: 'PatrickJS',
    repo: 'awesome-cursorrules',
    path: 'rules',
    runtime: 'cursor',
    // The repository declares CC0-1.0.
    license: licenseInfoFrom('CC0-1.0'),
};

export const CLINE_RULES_SOURCE: RuleDirSource = {
    sourceKey: 'cline-rules',
    label: 'Cline rule',
    owner: 'cline',
    repo: 'prompts',
    path: '.clinerules',
    runtime: 'cline',
    license: UNKNOWN_LICENSE,
};

export interface GitHubFileEntry {
    name: string;
    path: string;
    type: string;                    // "file" | "dir"
    sha?: string;
    size?: number;
    html_url?: string;
}

const NOISE = /^(readme|license|contributing|changelog)(\.|$)/i;

/** "nextjs-typescript-cursorrules-prompt-file.mdc" -> "Nextjs Typescript" */
export function ruleNameFromFile(fileName: string): string {
    const base = fileName
        .replace(/\.(mdc|md|txt|cursorrules)$/i, '')
        .replace(/-?cursorrules-prompt-file$/i, '')
        .replace(/[-_.]+/g, ' ')
        .trim();
    return base.replace(/\b\p{L}/gu, c => c.toUpperCase()) || fileName;
}

export function mapRuleFile(entry: GitHubFileEntry, src: RuleDirSource): Skill {
    const slug = entry.name.replace(/\.(mdc|md|txt|cursorrules)$/i, '').replace(/\s+/g, '-');
    const name = ruleNameFromFile(entry.name);
    return {
        id: `${src.owner}/${src.repo}/${slug}`.toLowerCase(),
        name,
        description: `${src.label}: ${name}. From ${src.owner}/${src.repo}.`,
        type: 'rule',
        origin: 'community-curated',
        family: src.sourceKey,
        triggers: undefined,
        capabilities: undefined,
        requires: { runtimes: [src.runtime] },
        install_command: null,
        source: src.sourceKey,
        source_repo: { owner: src.owner, repo: src.repo, path: entry.path, sha: entry.sha },
        redistributable: 'metadata-only',
        license: src.license,
        tags: [src.runtime, 'rules'],
        updated_at: null,
        isFavorite: false,
        editedFields: [],
        _meta: { [src.sourceKey]: { html_url: entry.html_url, size: entry.size } },
    };
}

export interface RuleDirFetchOptions {
    gitHubToken?: string;
    abortSignal?: AbortSignal;
}

export async function fetchRuleDirSkills(src: RuleDirSource, options: RuleDirFetchOptions = {}): Promise<Skill[]> {
    const path = src.path.split('/').map(encodeURIComponent).join('/');
    const entries = await fetchSourceJson<unknown>(
        gitHubApiUrl(`/repos/${src.owner}/${src.repo}/contents/${path}`),
        { headers: gitHubHeaders(options.gitHubToken), signal: options.abortSignal }
    );
    return requireList<GitHubFileEntry>(entries, 'GitHub')
        .filter(e => e?.type === 'file' && e.name && !NOISE.test(e.name))
        .map(e => mapRuleFile(e, src));
}
