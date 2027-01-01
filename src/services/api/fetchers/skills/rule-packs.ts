/**
 * Aider Conventions: Aider-AI/conventions (Apache-2.0) has one folder per convention, each with a
 * CONVENTIONS.md. One tree call finds them all.
 */

import { Skill } from '../../../../types';
import { licenseInfoFrom } from '../../utils/license-utils';
import { fetchSourceJson } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';
import { gitHubApiUrl, gitHubHeaders } from '../mcp/_shared';
import { ruleNameFromFile } from './github-rule-dirs';
import type { SkillFetchOptions } from './huggingface-skills';

const AIDER = { key: 'aider-conventions', owner: 'Aider-AI', repo: 'conventions' };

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
