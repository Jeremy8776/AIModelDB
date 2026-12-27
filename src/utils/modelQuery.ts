/**
 * The search box for models: turns a query into a test for one model.
 *
 * Invariant: this is the only place that decides whether a model matches a
 * query. The table, the tab counts, the suggestions and the agent search all
 * use it, so they always agree.
 */
import { commercialUseOf } from '../services/api/utils/license-utils';
import type { Model } from '../types';

/**
 * Parse advanced search syntax from query string.
 *
 * Supported operators:
 * - domain:ImageGen - Filter by domain
 * - license:MIT - Filter by license name
 * - downloads:>1000 - Filter by download count (>, <, >=, <=, =)
 * - tag:transformer - Include models with tag
 * - -tag:deprecated - Exclude models with tag
 * - source:huggingface - Filter by source
 * - provider:openai - Filter by provider
 * - is:favorite - Only favorites
 * - is:commercial - Only commercially usable
 */
interface ParsedQuery {
    textTerms: string[];
    domainFilter?: string;
    licenseFilter?: string;
    downloadsFilter?: { op: string; value: number };
    includeTags: string[];
    excludeTags: string[];
    sourceFilter?: string;
    providerFilter?: string;
    favoritesOnly?: boolean;
    commercialOnly?: boolean;
}

function parseAdvancedQuery(query: string): ParsedQuery {
    const result: ParsedQuery = {
        textTerms: [],
        includeTags: [],
        excludeTags: [],
    };

    if (!query.trim()) return result;

    // Split by spaces but respect quoted strings
    const tokens = query.match(/(?:[^\s"]+|"[^"]*")+/g) || [];

    for (const token of tokens) {
        const lower = token.toLowerCase();

        // domain:value
        if (lower.startsWith('domain:')) {
            result.domainFilter = token.slice(7).replace(/"/g, '');
        }
        // license:value
        else if (lower.startsWith('license:')) {
            result.licenseFilter = token.slice(8).replace(/"/g, '').toLowerCase();
        }
        // downloads:>1000 or downloads:>=1000 or downloads:<1000 or downloads:1000
        else if (lower.startsWith('downloads:')) {
            const val = token.slice(10);
            const match = val.match(/^(>=?|<=?|=)?(\d+)$/);
            if (match) {
                result.downloadsFilter = {
                    op: match[1] || '>=',
                    value: parseInt(match[2], 10)
                };
            }
        }
        // -tag:value (exclude)
        else if (lower.startsWith('-tag:')) {
            result.excludeTags.push(token.slice(5).replace(/"/g, '').toLowerCase());
        }
        // tag:value (include)
        else if (lower.startsWith('tag:')) {
            result.includeTags.push(token.slice(4).replace(/"/g, '').toLowerCase());
        }
        // source:value
        else if (lower.startsWith('source:')) {
            result.sourceFilter = token.slice(7).replace(/"/g, '').toLowerCase();
        }
        // provider:value
        else if (lower.startsWith('provider:')) {
            result.providerFilter = token.slice(9).replace(/"/g, '').toLowerCase();
        }
        // is:favorite
        else if (lower === 'is:favorite' || lower === 'is:fav') {
            result.favoritesOnly = true;
        }
        // is:commercial
        else if (lower === 'is:commercial') {
            result.commercialOnly = true;
        }
        // Regular text term
        else {
            result.textTerms.push(token.replace(/"/g, '').toLowerCase());
        }
    }

    return result;
}

const lower = (value?: string | null): string => (value ?? '').toLowerCase();

function compareDownloads(downloads: number, op: string, value: number): boolean {
    switch (op) {
        case '>': return downloads > value;
        case '<': return downloads < value;
        case '<=': return downloads <= value;
        case '=': return downloads === value;
        default: return downloads >= value;
    }
}

/** Every filter and every word must match. Words are looked for in the name, provider, source, licence, tags and description. */
export function compileModelQuery(query: string): (model: Model) => boolean {
    const parsed = parseAdvancedQuery(query);
    const domain = parsed.domainFilter?.toLowerCase();

    return model => {
        if (domain && lower(model.domain) !== domain) return false;
        if (parsed.licenseFilter
            && !lower(model.license?.name).includes(parsed.licenseFilter)
            && !lower(model.license?.type).includes(parsed.licenseFilter)) return false;
        if (parsed.downloadsFilter && !compareDownloads(model.downloads ?? 0, parsed.downloadsFilter.op, parsed.downloadsFilter.value)) return false;
        if (parsed.sourceFilter && !lower(model.source).includes(parsed.sourceFilter)) return false;
        if (parsed.providerFilter && !lower(model.provider).includes(parsed.providerFilter)) return false;
        if (parsed.favoritesOnly && !model.isFavorite) return false;
        if (parsed.commercialOnly && commercialUseOf(model.license) !== true) return false;

        if (parsed.includeTags.length || parsed.excludeTags.length) {
            const tags = (model.tags || []).map(t => String(t).toLowerCase());
            if (!parsed.includeTags.every(t => tags.includes(t))) return false;
            if (parsed.excludeTags.some(t => tags.includes(t))) return false;
        }

        if (parsed.textTerms.length === 0) return true;
        const text = `${model.name ?? ''} ${model.provider ?? ''} ${model.source ?? ''} ${model.license?.name ?? ''} ${(model.tags || []).join(' ')} ${model.description ?? ''}`.toLowerCase();
        return parsed.textTerms.every(term => text.includes(term));
    };
}
