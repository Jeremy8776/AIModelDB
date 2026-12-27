/**
 * Two small rule collections: Aider Conventions and the cursor-rules-awesome package.
 *
 * - Aider-AI/conventions (Apache-2.0) has one folder per convention, each with a CONVENTIONS.md.
 *   One tree call finds them all.
 * - cursor-rules-awesome is one npm package with one rule file, so it is one record.
 */

import { Skill } from '../../../../types';
import { licenseInfoFrom } from '../../utils/license-utils';
import { fetchSourceJson } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';
import { gitHubApiUrl, gitHubHeaders, gitHubOwnerRepo } from '../mcp/_shared';
import { ruleNameFromFile } from './github-rule-dirs';
import type { SkillFetchOptions } from './huggingface-skills';

const AIDER = { key: 'aider-conventions', owner: 'Aider-AI', repo: 'conventions' };
const CURSOR_PACK = { key: 'cursor-rules-awesome', url: 'https://registry.npmjs.org/cursor-rules-awesome/latest' };

const BASE = {
    type: 'rule', origin: 'community-curated', triggers: undefined, capabilities: undefined,
    redistributable: 'metadata-only', updated_at: null, isFavorite: false, editedFields: [],
} as const;

export function mapAiderConvention(path: string, sha?: string): Skill {
    const folder = path.split('/').slice(0, -1).join('/');
    const name = ruleNameFromFile(folder);
    return {
        ...BASE,
        editedFields: [],
        id: `${AIDER.owner}/${AIDER.repo}/${folder}`.toLowerCase(),
        name: `${name} conventions`,
        description: `Aider coding conventions: ${name}. From ${AIDER.owner}/${AIDER.repo}.`,
        family: AIDER.key,
        requires: { runtimes: ['generic'] },
        install_command: 'aider --read CONVENTIONS.md',
        source: AIDER.key,
        source_repo: { owner: AIDER.owner, repo: AIDER.repo, path, sha },
        license: licenseInfoFrom('Apache-2.0'),
        tags: ['aider', 'conventions'],
    };
}

export async function fetchAiderConventions(options: SkillFetchOptions = {}): Promise<Skill[]> {
    const data = await fetchSourceJson<{ tree?: unknown }>(
        gitHubApiUrl(`/repos/${AIDER.owner}/${AIDER.repo}/git/trees/main?recursive=1`),
        { headers: gitHubHeaders(options.gitHubToken), signal: options.abortSignal });
    return requireList<{ path?: string; sha?: string }>(data?.tree, 'GitHub')
        .filter(file => /^[^/]+\/(?:.+\/)?CONVENTIONS\.md$/i.test(file?.path || ''))
        .map(file => mapAiderConvention(file.path!, file.sha));
}

export interface NpmPackage {
    name: string;
    version?: string;
    description?: string;
    license?: string;
    homepage?: string;
    keywords?: string[];
    repository?: { url?: string } | string;
}

export function mapCursorRulePack(raw: NpmPackage): Skill {
    const repo = gitHubOwnerRepo(typeof raw.repository === 'string' ? raw.repository : raw.repository?.url || raw.homepage);
    return {
        ...BASE,
        editedFields: [],
        id: `npm/${raw.name}`.toLowerCase(),
        name: raw.name,
        description: raw.description ?? null,
        family: CURSOR_PACK.key,
        requires: { runtimes: ['cursor'] },
        install_command: `npm install --save-dev ${raw.name}`,
        source: CURSOR_PACK.key,
        source_repo: repo ? { ...repo, path: '.cursorrules' } : null,
        license: licenseInfoFrom(raw.license),
        tags: Array.from(new Set(['cursor', 'rules', ...(raw.keywords || []).slice(0, 20)])),
        _meta: { [CURSOR_PACK.key]: { version: raw.version, homepage: raw.homepage } },
    };
}

export async function fetchCursorRulePack(options: SkillFetchOptions = {}): Promise<Skill[]> {
    const data = await fetchSourceJson<NpmPackage>(CURSOR_PACK.url, { signal: options.abortSignal });
    if (!data?.name) throw new Error('The npm registry answered in a format this app does not know.');
    return [mapCursorRulePack(data)];
}
