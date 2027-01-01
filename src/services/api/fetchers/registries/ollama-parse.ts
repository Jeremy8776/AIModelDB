/**
 * Reads ollama.com pages. Pure: HTML in, records out. The HTML parser is passed in, because it is
 * about 215 KB and only loaded when a sync needs it.
 *
 * Selectors use links, headings and wording, not style classes, wherever the page allows it.
 * Tests run on a cut of the live pages in __fixtures__; refresh it when the site changes.
 */

import type { load } from 'cheerio';
import { Model } from '../../../../types';
import { parseRelativeDate } from '../../../../utils';
import { classifyImageInput } from '../../utils/domain-utils';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { ollamaLicense, ollamaMaker } from './ollama-family';

type Load = typeof load;

/** Badges that say what a model can do. */
const CAPABILITIES = new Set(['tools', 'vision', 'thinking', 'embedding', 'audio', 'decision', 'cloud']);
/** "8b", "270m", "8x7b", "e2b". Lower case only: pull counts look the same but end in "M". */
const SIZE = /^(e?\d+(\.\d+)?|\d+x\d+(\.\d+)?)[bm]$/;
const MULTIPLIER: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9 };

const tidy = (text: string) => text.replace(/[\s\u00a0]+/g, ' ').trim();

function parsePulls(text: string): number | null {
    const match = text.match(/([\d.,]+)\s*([KMB])?\s*Pulls/i);
    if (!match) return null;
    const count = Number(match[1].replace(/,/g, '')) * (MULTIPLIER[match[2]?.toUpperCase()] ?? 1);
    return Number.isFinite(count) ? Math.round(count) : null;
}

function ollamaDomain(name: string, badges: string[]): Model['domain'] {
    if (badges.includes('embedding')) return 'Embedding';
    if (badges.includes('decision')) return 'Decision';
    if (badges.includes('vision') || badges.includes('audio')) return classifyImageInput(name, badges.includes('audio'));
    return 'LLM';
}

/** The library page: one record per model. Empty when the page no longer has the known layout. */
export function parseOllamaLibrary(html: string, loadHtml: Load): Model[] {
    const $ = loadHtml(html);
    const models: Model[] = [];
    $('li').each((_, el) => {
        const link = $(el).find('a[href^="/library/"]').first();
        const href = link.attr('href') || '';
        const id = href.replace('/library/', '');
        if (!id) return;

        const name = tidy(link.find('h2').first().text()) || id;
        const text = tidy($(el).text());
        const badges = $(el).find('span').map((__, span) => ($(span).children().length ? '' : tidy($(span).text()))).get();
        const capabilities = Array.from(new Set(badges.filter(b => CAPABILITIES.has(b))));
        const sizes = Array.from(new Set(badges.filter(b => SIZE.test(b)))).map(b => b.slice(0, -1) + b.slice(-1).toUpperCase());

        // The tooltip holds the exact time. The visible text ("2 years ago") is the fallback.
        const exact = $(el).find('[title]').map((__, node) => Date.parse($(node).attr('title') || '')).get().find(ms => Number.isFinite(ms));
        const relative = text.match(/Updated\s+(.+?\s+ago)/i)?.[1];
        const updated = exact !== undefined ? new Date(exact) : relative ? parseRelativeDate(relative) : null;
        const pulls = parsePulls(text);

        models.push({
            id: `ollama-${id}`,
            name,
            description: tidy(link.find('p').first().text()) || null,
            provider: ollamaMaker(id),
            source: 'Ollama Library',
            url: `https://ollama.com${href}`,
            tags: ['ollama', 'gguf', ...capabilities],
            downloads: pulls,
            domain: ollamaDomain(name, capabilities),
            context_window: null,
            parameters: sizes.length ? sizes.join(', ') : null,
            // The page of the default variant has it, see parseOllamaLicenseFiles.
            license: UNKNOWN_LICENSE,
            hosting: { weights_available: true, api_available: false, on_premise_friendly: true, providers: ['Ollama'] },
            updated_at: updated ? updated.toISOString() : null,
            // Ollama only says when a model was last updated.
            release_date: null,
            analytics: pulls === null ? {} : { pulls },
        });
    });
    return models;
}

export interface OllamaDetail {
    context: string | null;
    inputs: string[];
    /** The page of the default variant, for example "/library/llama3.1:latest". */
    variant: string | null;
}

/** The context window, input types and link of the default variant, from a model page. */
export function parseOllamaDetail(html: string, loadHtml: Load): OllamaDetail {
    const $ = loadHtml(html);
    // Each variant is a link such as "4.9GB · 128K context window · Text, Image · 2 months ago".
    const rows = $('a[href^="/library/"]').map((_, el) => ({ text: tidy($(el).text()), href: $(el).attr('href') || '' })).get()
        .filter(({ text }) => /context window/i.test(text));
    const row = rows.find(({ text }) => /:latest\b/.test(text)) || rows[0];
    const parts = (row?.text || '').split('·').map(tidy);
    const at = parts.findIndex(part => /context window/i.test(part));
    return {
        context: at === -1 ? null : tidy(parts[at].replace(/context window/i, '')) || null,
        variant: row?.href || null,
        inputs: (at === -1 ? '' : parts[at + 1] || '').toLowerCase().split(',').map(tidy).filter(Boolean),
    };
}

/** The first words of each licence file, from the page of a variant. */
export function parseOllamaLicenseFiles(html: string, loadHtml: Load): string[] {
    const $ = loadHtml(html);
    return $('a[href*="/blobs/"]').filter((_, el) => tidy($(el).text()).toLowerCase() === 'license')
        .map((_, el) => tidy($(el).parent().next().text())).get().filter(Boolean);
}

/** Adds the facts of the model page and the licence files to the record from the library page. */
export function withOllamaDetail(model: Model, detail: Omit<OllamaDetail, 'variant'>, licenseFiles: string[] = []): Model {
    const audio = detail.inputs.includes('audio') || detail.inputs.includes('video');
    const image = detail.inputs.includes('image');
    return {
        ...model,
        context_window: detail.context,
        license: ollamaLicense(licenseFiles),
        domain: model.domain === 'LLM' && (image || audio) ? classifyImageInput(model.name, audio) : model.domain,
    };
}
