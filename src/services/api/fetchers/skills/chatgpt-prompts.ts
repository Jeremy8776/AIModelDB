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
    // A cut in the middle of an emoji leaves half a character behind.
    return flat.length > EXCERPT_CHARS ? `${flat.slice(0, EXCERPT_CHARS).replace(/[\uD800-\uDBFF]$/, '').trimEnd()}...` : flat;
}

/**
 * One record per title. A title used twice gets a number, so neither is lost. The number is
 * never one that makes the slug of another title ("Act as X" twice, and "Act as X 2"). Pure.
 */
export function mapPromptsCsv(csv: string): Skill[] {
    const rows = parseCSV(csv, MAX_CSV_CHARS)
        .map(row => ({ row, name: row.act?.trim(), slug: slugOf(row.act?.trim() || '') }))
        .filter(({ row, name, slug }) => name && slug && row.prompt?.trim());
    const titles = new Set(rows.map(({ slug }) => slug));
    const used = new Set<string>();
    const uniqueSlug = (slug: string): string => {
        let unique = slug;
        for (let n = 2; used.has(unique) || (unique !== slug && titles.has(unique)); n++) unique = `${slug}-${n}`;
        used.add(unique);
        return unique;
    };
    return rows.map(({ row, name, slug }): Skill => {
        const kind = row.type?.trim().toLowerCase();
        return {
            id: `f/awesome-chatgpt-prompts/${uniqueSlug(slug)}`,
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
        };
    });
}

export async function fetchChatGptPrompts(options: { abortSignal?: AbortSignal } = {}): Promise<Skill[]> {
    const skills = mapPromptsCsv(await fetchSourceText(PROMPTS_CSV_URL, { signal: options.abortSignal }));
    if (skills.length === 0) throw new Error('The prompt list has a format this app does not know.');
    return skills;
}
