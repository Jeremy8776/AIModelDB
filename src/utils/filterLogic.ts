import { commercialUseOf } from '../services/api/utils/license-utils';
import { Domain, Model } from '../types';
import { compareNumbers, dateValue, SortDirection } from './compare';
import { compileModelQuery } from './modelQuery';
import { priceSortValue } from './priceFormat';

export interface FilterOptions {
    query: string;
    domainPick: Domain | 'All';
    sortKey: 'recent' | 'name' | 'provider' | 'downloads' | 'release_date' | 'domain' | 'parameters' | 'pricing' | 'license';
    sortDirection?: 'asc' | 'desc';
    minDownloads: number;
    pageSize: number | null;
    licenseTypes?: Array<'Proprietary' | 'OSI' | 'Copyleft' | 'Non-Commercial' | 'Custom'>;
    commercialAllowed?: boolean | null;
    includeTags?: string[];
    excludeTags?: string[];
    favoritesOnly?: boolean;
    hideNSFW?: boolean;
}

const NSFW_TAGS = ['nsfw', 'adult', 'explicit', 'mature', 'xxx', 'porn', 'hentai', 'nude', 'nudity', 'erotic'];

const SIZE_UNITS: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 };

// The size with its unit, else the first number on its own.
const SIZE_WITH_UNIT = /(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(thousand|million|billion|trillion|bn|[kmbt])(?![a-z])/;
const PLAIN_NUMBER = /(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)/;

/** "70B" -> 70e9, "8x7B" -> 56e9 (8 experts of 7B), "1.5T" -> 1.5e12. Null when no size is given. */
export function parseParameterCount(raw?: string | null): number | null {
    const text = String(raw ?? '').toLowerCase().replace(/(\d),(?=\d{3})/g, '$1');
    const match = SIZE_WITH_UNIT.exec(text) ?? PLAIN_NUMBER.exec(text);
    return match ? Number(match[1] ?? 1) * Number(match[2]) * (SIZE_UNITS[match[3]] ?? 1) : null;
}

export const filterModels = (models: Model[], options: FilterOptions): Model[] => {
    const { query, domainPick, sortKey, sortDirection = 'asc', minDownloads, licenseTypes = [], commercialAllowed = null, includeTags = [], excludeTags = [], favoritesOnly = false, hideNSFW = false } = options;

    // Early return if no models
    if (!models || models.length === 0) return [];

    let list = models.filter(Boolean);

    // gate for web sources only; imports bypass
    if (minDownloads > 0) {
        list = list.filter(m => m.source === "Import" || (m.downloads ?? 0) >= minDownloads);
    }

    // The same matcher gives the tab counts, so a tab never promises rows the table does not show.
    if (query.trim()) {
        list = list.filter(compileModelQuery(query));
    }

    if (domainPick !== "All") {
        list = list.filter(m => m.domain === domainPick);
    }

    if (licenseTypes.length) {
        list = list.filter(m => m.license && licenseTypes.includes(m.license.type));
    }

    if (commercialAllowed !== null) {
        // A licence that is not known is neither "allowed" nor "not allowed".
        list = list.filter(m => commercialUseOf(m.license) === commercialAllowed);
    }

    if (favoritesOnly) {
        list = list.filter(m => m.isFavorite);
    }

    // Hide NSFW content - checks both the flag and common NSFW tags
    if (hideNSFW) {
        list = list.filter(m => {
            // The user's own decision comes before the flag and the tags
            if (m.nsfwOverride) return m.nsfwOverride !== 'flagged';
            // Check the explicit NSFW flag
            if (m.isNSFWFlagged) return false;
            // Also check for NSFW-related tags
            const tags = (m.tags || []).map(t => String(t).toLowerCase());
            return !NSFW_TAGS.some(nsfwTag => tags.includes(nsfwTag));
        });
    }

    if (includeTags.length) {
        const inc = includeTags.map(t => String(t).toLowerCase().trim()).filter(Boolean);
        list = list.filter(m => {
            const tags = (m.tags || []).map(t => String(t).toLowerCase());
            return inc.every(t => tags.includes(t));
        });
    }

    if (excludeTags.length) {
        const exc = excludeTags.map(t => String(t).toLowerCase().trim()).filter(Boolean);
        list = list.filter(m => {
            const tags = (m.tags || []).map(t => String(t).toLowerCase());
            return exc.every(t => !tags.includes(t));
        });
    }

    return sortModels(list, sortKey, sortDirection);
};

/**
 * Columns sorted by a number. A model without the value sorts last in both
 * directions. The value is worked out once per model, not once per comparison.
 */
const NUMERIC_KEYS: Partial<Record<FilterOptions['sortKey'], (m: Model) => number | null>> = {
    recent: m => dateValue(m.updated_at),
    release_date: m => dateValue(m.release_date),
    parameters: m => parseParameterCount(m.parameters),
    pricing: m => priceSortValue(m),
    downloads: m => m.downloads ?? null,
};

const TEXT_KEYS: Partial<Record<FilterOptions['sortKey'], (m: Model) => string>> = {
    name: m => m.name ?? '',
    provider: m => m.provider ?? '',
    domain: m => m.domain ?? '',
    license: m => m.license?.name ?? '',
};

function sortModels(list: Model[], sortKey: FilterOptions['sortKey'], direction: SortDirection): Model[] {
    const text = TEXT_KEYS[sortKey];
    if (text) {
        const dir = direction === 'asc' ? 1 : -1;
        return list.sort((a, b) => dir * text(a).localeCompare(text(b)));
    }
    const value = NUMERIC_KEYS[sortKey] ?? NUMERIC_KEYS.recent!;
    const values = new Map(list.map(m => [m, value(m)]));
    return list.sort((a, b) => compareNumbers(values.get(a)!, values.get(b)!, direction));
}
