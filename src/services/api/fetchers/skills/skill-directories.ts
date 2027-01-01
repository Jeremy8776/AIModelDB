/**
 * Two public skill directories: Skills Directory and AgentSkills.to.
 *
 * - https://www.skillsdirectory.com/api/registry (documented, no key, 100 a page): { skills:
 *   [{ slug, name, description, repository: "owner/repo", category, author, stars, tags }] }.
 *   It lists over 800,000 skills, so the cap keeps the best voted.
 * - https://agentskills.to/api/skills (no key, up to 1,000 a page, `offset`): { skills: [{ slug,
 *   name, description, total_install, category, github_json: { owner, repo }, metadata:
 *   { install_command } }] }, most installed first. A skill without its own text carries the site's
 *   slogan. The site fails from offset 3,000, so the app stops there.
 *
 * Both index skills from GitHub, so ids are "owner/repo/slug" and one skill in both is one record.
 * Neither gives a licence. Both are only read, and link back to the listing.
 */

import { Skill } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { SkillSchema } from '../../schemas';
import { fetchSourceJson, withRateLimitRetry } from '../../utils/source-http';
import { requireList, trackParts } from '../../utils/source-result';
import type { SkillFetchOptions } from './huggingface-skills';

const SKILLS_DIRECTORY_URL = 'https://www.skillsdirectory.com/api/registry';
const AGENT_SKILLS_URL = 'https://agentskills.to/api/skills';
/** Repositories another source reads in full. Its ids have the folder, so ours must too. */
const INDEXED_REPOS = new Set(['anthropics/skills', 'huggingface/skills']);
const AGENT_SKILLS_SLOGAN = /^discover and install skills for ai agents\.?$/i;

export interface SkillsDirectoryEntry {
    slug: string;
    name?: string;
    description?: string | null;
    repository?: string | null;      // "owner/repo"
    category?: string | null;
    author?: string | null;
    stars?: number;
    verified?: boolean;
    tags?: string[];
}

export interface AgentSkillsEntry {
    slug: string;
    name?: string;
    description?: string | null;
    category?: string | null;
    total_install?: number;
    github_json?: { owner?: string; repo?: string } | null;
    metadata?: { install_command?: string } | null;
}

interface Listing {
    source: string;
    slug: string;
    name: string;
    description: string | null;
    repo: { owner: string; repo: string } | null;
    category?: string | null;
    tags?: string[];
    installCommand?: string | null;
    meta: Record<string, unknown>;
}

function toSkill({ source, slug, name, description, repo, category, tags, installCommand, meta }: Listing): Skill {
    const base = repo ? `${repo.owner}/${repo.repo}`.toLowerCase() : source;
    const path = !repo ? slug : INDEXED_REPOS.has(base) ? `skills/${name}` : name;
    return {
        id: `${base}/${path}`.toLowerCase().replace(/\s+/g, '-'),
        name,
        description,
        type: 'skill',
        origin: 'community-curated',
        family: source,
        triggers: undefined,
        capabilities: undefined,
        requires: { runtimes: ['generic'] },
        install_command: installCommand ?? null,
        source,
        // Neither directory says where in the repository the skill is.
        source_repo: repo ? { ...repo, path: '' } : null,
        redistributable: 'metadata-only',
        license: UNKNOWN_LICENSE,
        tags: Array.from(new Set([category, ...(Array.isArray(tags) ? tags : [])]
            .filter((tag): tag is string => typeof tag === 'string' && tag !== '').map(tag => tag.toLowerCase()))),
        updated_at: null,
        isFavorite: false,
        editedFields: [],
        _meta: { [source]: meta },
    };
}

export function mapSkillsDirectoryEntry(raw: SkillsDirectoryEntry): Skill {
    const [owner, repo] = (raw.repository || '').split('/');
    return toSkill({
        source: 'skills-directory', slug: raw.slug, name: raw.name || raw.slug, description: raw.description || null,
        repo: owner && repo ? { owner, repo } : null, category: raw.category, tags: raw.tags,
        meta: { listingUrl: `https://www.skillsdirectory.com/skills/${raw.slug}`, author: raw.author, repositoryStars: raw.stars, verified: raw.verified },
    });
}

export function mapAgentSkillsEntry(raw: AgentSkillsEntry): Skill {
    const { owner, repo } = raw.github_json || {};
    const description = raw.description?.trim() || null;
    return toSkill({
        source: 'agentskills-to', slug: raw.slug, name: raw.name || raw.slug,
        description: description && !AGENT_SKILLS_SLOGAN.test(description) ? description : null,
        repo: owner && repo ? { owner, repo } : null, category: raw.category, installCommand: raw.metadata?.install_command,
        meta: { listingUrl: `https://agentskills.to/skills/${raw.slug}`, installs: raw.total_install },
    });
}

async function readPages<T extends { slug: string }>(
    urlFor: (offset: number) => string, pageSize: number, cap: number, label: string, map: (raw: T) => Skill, options: SkillFetchOptions
): Promise<Skill[]> {
    const signal = options.abortSignal;
    const parts = trackParts();
    const found = new Map<string, Skill>();
    /** The merge drops a record that fails the schema without a word. Checked here, the sync can count it. */
    const readRow = (row: T): Skill | null => {
        if (!row?.slug) return null;
        const skill = map(row);
        SkillSchema.parse(skill);
        return skill;
    };
    // No short page was seen, so the end is not known: a directory that holds exactly the cap looks the
    // same as a larger one. The note says "may" for that reason. A failed request is reported apart.
    let mayHoldMore = true;
    let repeats = false;
    for (let offset = 0; offset < cap; offset += pageSize) {
        const rows = await parts.attempt(async () => requireList<T>((await withRateLimitRetry(
            () => fetchSourceJson<{ skills?: unknown }>(urlFor(offset), { signal }), signal))?.skills, label));
        const before = found.size;
        for (const skill of parts.mapEach(rows ?? [], readRow)) {
            if (!found.has(skill.id)) found.set(skill.id, skill);
        }
        if (!rows || rows.length < pageSize) {
            mayHoldMore = false;
            break;
        }
        // A page with nothing new means the directory ignores the offset.
        if (found.size === before) {
            repeats = true;
            break;
        }
    }
    if (mayHoldMore) {
        // A directory that repeats itself is a fault. Otherwise the app stopped at its own limit, also when
        // a few entries came twice and fewer than `cap` are left.
        const report = repeats ? parts.note : parts.limit;
        report(`${label} may list more than the ${found.size.toLocaleString('en-GB')} skills read in one sync, so the list may not be complete.`);
    }
    parts.finish(found.size).forEach(message => options.onWarning?.(message));
    return Array.from(found.values());
}

export const fetchSkillsDirectory = (options: SkillFetchOptions = {}): Promise<Skill[]> => readPages<SkillsDirectoryEntry>(
    offset => `${SKILLS_DIRECTORY_URL}?limit=100&offset=${offset}&sort=votes`, 100, 1000, 'Skills Directory', mapSkillsDirectoryEntry, options);

/** Nine in ten have no description. Such a row is only a name, so it is left out. */
export const fetchAgentSkillsTo = async (options: SkillFetchOptions = {}): Promise<Skill[]> => (await readPages<AgentSkillsEntry>(
    offset => `${AGENT_SKILLS_URL}?limit=1000&offset=${offset}`, 1000, 3000, 'AgentSkills.to', mapAgentSkillsEntry, options)).filter(skill => skill.description);
