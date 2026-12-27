/**
 * Hugging Face skills fetcher.
 *
 * Source: the `skills/` folder of github.com/huggingface/skills (Apache-2.0). One contents call
 * lists the folders; each SKILL.md is read from raw.githubusercontent.com for its front matter.
 */

import { Skill } from '../../../../types';
import { readFrontMatter } from '../../utils/front-matter';
import { licenseInfoFrom } from '../../utils/license-utils';
import { fetchSourceJson, fetchSourceText } from '../../utils/source-http';
import { requireList, trackParts } from '../../utils/source-result';
import { gitHubApiUrl, gitHubHeaders } from '../mcp/_shared';
import { latestCommitDate } from './_shared';

const SOURCE_KEY = 'huggingface-skills';
const OWNER = 'huggingface';
const REPO = 'skills';

export function mapHuggingFaceSkill(folder: string, markdown: string, updatedAt: string | null = null): Skill {
    const fields = readFrontMatter(markdown);
    return {
        id: `${OWNER}/${REPO}/skills/${folder}`.toLowerCase(),
        name: fields.name || folder,
        description: fields.description || null,
        type: 'skill',
        origin: 'community-curated',
        family: SOURCE_KEY,
        triggers: undefined,
        capabilities: undefined,
        requires: { runtimes: ['generic'] },
        install_command: `hf skills add ${folder}`,
        source: SOURCE_KEY,
        source_repo: { owner: OWNER, repo: REPO, path: `skills/${folder}` },
        redistributable: 'yes',
        license: licenseInfoFrom('Apache-2.0'),
        tags: ['huggingface'],
        updated_at: updatedAt,
        isFavorite: false,
        editedFields: [],
        _meta: fields.compatibility ? { [SOURCE_KEY]: { compatibility: fields.compatibility } } : undefined,
    };
}

export interface SkillFetchOptions {
    gitHubToken?: string;
    abortSignal?: AbortSignal;
    onWarning?: (message: string) => void;
}

export async function fetchHuggingFaceSkills(options: SkillFetchOptions = {}): Promise<Skill[]> {
    const signal = options.abortSignal;
    const listing = await fetchSourceJson<unknown>(
        gitHubApiUrl(`/repos/${OWNER}/${REPO}/contents/skills`), { headers: gitHubHeaders(options.gitHubToken), signal });
    const folders = requireList<{ name: string; type: string }>(listing, 'GitHub').filter(entry => entry?.type === 'dir').map(entry => entry.name);
    const updatedAt = await latestCommitDate(OWNER, REPO, signal);
    const parts = trackParts();
    const skills = await Promise.all(folders.map(async folder => {
        const url = `https://raw.githubusercontent.com/${OWNER}/${REPO}/main/skills/${encodeURIComponent(folder)}/SKILL.md`;
        const markdown = await parts.attempt(() => fetchSourceText(url, { signal }));
        return markdown === undefined ? null : mapHuggingFaceSkill(folder, markdown, updatedAt);
    }));
    const found = skills.filter((skill): skill is Skill => skill !== null);
    parts.finish(found.length).forEach(message => options.onWarning?.(message));
    return found;
}
