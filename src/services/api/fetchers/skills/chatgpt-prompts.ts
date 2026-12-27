/**
 * Awesome ChatGPT Prompts fetcher.
 *
 * Source: prompts.csv in github.com/f/awesome-chatgpt-prompts (CC0-1.0, about 12 MB).
 * Columns: act, prompt, for_devs, type, contributor.
 *
 * Only the start of a prompt is stored. The full texts would add 12 MB to a list that is kept
 * in memory and saved on every change; the record links to the source for the rest.
 */

import { Skill } from '../../../../types';
import { parseCSV } from '../../../../utils/format';
import { licenseInfoFrom } from '../../utils/license-utils';
import { fetchSourceText } from '../../utils/source-http';

export const PROMPTS_CSV_URL = 'https://raw.githubusercontent.com/f/awesome-chatgpt-prompts/main/prompts.csv';
const SOURCE_KEY = 'awesome-chatgpt-prompts';
const MAX_CSV_CHARS = 40 * 1024 * 1024;
const EXCERPT_CHARS = 300;

const slugOf = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80);

function excerpt(prompt: string): string {
    const flat = prompt.replace(/\s+/g, ' ').trim();
    return flat.length > EXCERPT_CHARS ? `${flat.slice(0, EXCERPT_CHARS).trimEnd()}...` : flat;
}

/** One record per title. A title used twice gets a number, so neither is lost. Pure. */
export function mapPromptsCsv(csv: string): Skill[] {
    const used = new Map<string, number>();
    return parseCSV(csv, MAX_CSV_CHARS).flatMap((row): Skill[] => {
        const name = row.act?.trim();
        const slug = slugOf(name || '');
        if (!name || !slug || !row.prompt?.trim()) return [];
        const count = (used.get(slug) ?? 0) + 1;
        used.set(slug, count);
        const kind = row.type?.trim().toLowerCase();
        return [{
            id: `f/awesome-chatgpt-prompts/${slug}${count > 1 ? `-${count}` : ''}`,
            name,
            description: excerpt(row.prompt),
            type: 'prompt',
            origin: 'community-curated',
            family: SOURCE_KEY,
            triggers: undefined,
            capabilities: undefined,
            requires: { runtimes: ['generic'] },
            install_command: null,
            source: SOURCE_KEY,
            source_repo: { owner: 'f', repo: 'awesome-chatgpt-prompts', path: 'prompts.csv' },
            redistributable: 'yes',
            license: licenseInfoFrom('CC0-1.0'),
            tags: ['prompt', ...(row.for_devs?.trim().toUpperCase() === 'TRUE' ? ['developer'] : []), ...(kind && kind !== 'text' ? [kind] : [])],
            updated_at: null,
            isFavorite: false,
            editedFields: [],
            _meta: row.contributor?.trim() ? { [SOURCE_KEY]: { contributor: row.contributor.trim() } } : undefined,
        }];
    });
}

export async function fetchChatGptPrompts(options: { abortSignal?: AbortSignal } = {}): Promise<Skill[]> {
    const skills = mapPromptsCsv(await fetchSourceText(PROMPTS_CSV_URL, { signal: options.abortSignal }));
    if (skills.length === 0) throw new Error('The prompt list has a format this app does not know.');
    return skills;
}
