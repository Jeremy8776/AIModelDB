/**
 * Filters and orders the model list: the search box, the sidebar filters, then the sort.
 * What the search box means is decided in ./searchMatch.
 *
 * Invariant: no function changes its input array.
 */
import { commercialUseOf } from '../services/api/utils/license-utils';
import { Domain, Model } from '../types';
import { compareNumbers, dateValue, SortDirection } from './compare';
import { memoryFit, memoryNeededGb } from './memoryFit';
import { hasCapability } from './modelCapabilities';
import { contextTokens, parameterCount } from './modelNumbers';
import { priceSortValue } from './priceFormat';
import { compileSearch, searchRecords, sortByMatch } from './searchMatch';

export const MODEL_SORT_KEYS = ['recent', 'name', 'provider', 'downloads', 'release_date', 'domain', 'parameters', 'context', 'pricing', 'license'] as const;
export type ModelSortKey = typeof MODEL_SORT_KEYS[number];

export interface SidebarFilters {
    domainPick: Domain | 'All';
    minDownloads: number;
    licenseTypes?: Array<'Proprietary' | 'OSI' | 'Copyleft' | 'Non-Commercial' | 'Custom'>;
    commercialAllowed?: boolean | null;
    includeTags?: string[];
    excludeTags?: string[];
    favoritesOnly?: boolean;
    hideNSFW?: boolean;
    openWeightsOnly?: boolean;
    toolsOnly?: boolean;
    /** Tokens. */
    minContext?: number | null;
    /** US dollars per 1M tokens, blended as in the price column. */
    maxPrice?: number | null;
    /** Number of weights. */
    maxParameters?: number | null;
    /** Only models that fit in this much memory (an estimate, see ./memoryFit). */
    fitsMemoryGb?: number | null;
}

export interface FilterOptions extends SidebarFilters {
    query: string;
    /** 'match' puts the best search result first. */
    sortKey: ModelSortKey | 'match';
    sortDirection?: SortDirection;
    pageSize: number | null;
}

const NSFW_TAGS = ['nsfw', 'adult', 'explicit', 'mature', 'xxx', 'porn', 'hentai', 'nude', 'nudity', 'erotic'];

const lowerTags = (values: readonly string[] | undefined): string[] => (values ?? []).map(t => String(t).toLowerCase().trim()).filter(Boolean);

function hasHiddenContent(m: Model): boolean {
    // The user's own decision comes before the flag and the tags
    if (m.nsfwOverride) return m.nsfwOverride === 'flagged';
    if (m.isNSFWFlagged) return true;
    const tags = lowerTags(m.tags);
    return NSFW_TAGS.some(tag => tags.includes(tag));
}

/** One rule per active filter. A rule answers null when the model does not say. */
function sidebarRules(filters: SidebarFilters): Array<(m: Model) => boolean | null> {
    const { domainPick, minDownloads, licenseTypes = [], commercialAllowed = null } = filters;
    const include = lowerTags(filters.includeTags);
    const exclude = lowerTags(filters.excludeTags);
    const rules: Array<(m: Model) => boolean | null> = [];

    // gate for web sources only; imports bypass
    if (minDownloads > 0) rules.push(m => m.source === 'Import' || (m.downloads ?? 0) >= minDownloads);
    if (domainPick !== 'All') rules.push(m => m.domain === domainPick);
    if (licenseTypes.length) rules.push(m => !!m.license && licenseTypes.includes(m.license.type));
    // A licence that is not known is neither "allowed" nor "not allowed".
    if (commercialAllowed !== null) rules.push(m => commercialUseOf(m.license) === commercialAllowed);
    if (filters.favoritesOnly) rules.push(m => !!m.isFavorite);
    if (filters.hideNSFW) rules.push(m => !hasHiddenContent(m));
    if (include.length) rules.push(m => { const tags = lowerTags(m.tags); return include.every(t => tags.includes(t)); });
    if (exclude.length) rules.push(m => { const tags = lowerTags(m.tags); return exclude.every(t => !tags.includes(t)); });
    if (filters.openWeightsOnly) rules.push(m => m.hosting?.weights_available === true);
    if (filters.toolsOnly) rules.push(m => hasCapability(m, 'tools'));

    const limit = (value: (m: Model) => number | null, passes: (actual: number) => boolean) => rules.push(m => {
        const actual = value(m);
        return actual === null ? null : passes(actual);
    });
    const { minContext, maxPrice, maxParameters, fitsMemoryGb } = filters;
    if (minContext) limit(contextTokens, tokens => tokens >= minContext);
    if (maxPrice != null) limit(priceSortValue, price => price <= maxPrice);
    if (maxParameters) limit(parameterCount, count => count <= maxParameters);
    if (fitsMemoryGb) {
        // A model without downloadable weights cannot run here, so it is a plain "no".
        rules.push(m => {
            if (m.hosting?.weights_available !== true) return false;
            return memoryNeededGb(m) === null ? null : memoryFit(m, fitsMemoryGb) !== 'too-big';
        });
    }
    return rules;
}

/**
 * Applies the sidebar filters. `unknown` counts the models that are only left out because they
 * have no context, price or size to compare, so the app can say that the answer is not complete.
 */
export function applySidebarFilters(models: Model[], filters: SidebarFilters): { list: Model[]; unknown: number } {
    const rules = sidebarRules(filters);
    if (rules.length === 0) return { list: models, unknown: 0 };
    const list: Model[] = [];
    let unknown = 0;
    for (const model of models) {
        let answer: boolean | null = true;
        for (const rule of rules) {
            const passes = rule(model);
            if (passes === false) { answer = false; break; }
            if (passes === null) answer = null;
        }
        if (answer) list.push(model);
        else if (answer === null) unknown++;
    }
    return { list, unknown };
}

/** Models that the search box leaves out only because they do not say, and that pass the sidebar. */
export function countUnknownInSearch(models: Model[], query: string, filters: SidebarFilters): number {
    const search = compileSearch('models', query);
    if (!search.active) return 0;
    const { list, unknown } = applySidebarFilters(models.filter(search.unknown), filters);
    return list.length + unknown;
}

export const filterModels = (models: Model[], options: FilterOptions): Model[] => {
    if (!models || models.length === 0) return [];
    const matched = searchRecords('models', models.filter(Boolean), options.query);
    return sortModels(applySidebarFilters(matched, options).list, options.sortKey, options.sortDirection, options.query);
};

/**
 * Columns sorted by a number. A model without the value sorts last in both
 * directions. The value is worked out once per model, not once per comparison.
 */
const NUMERIC_KEYS: Partial<Record<ModelSortKey, (m: Model) => number | null>> = {
    recent: m => dateValue(m.updated_at),
    release_date: m => dateValue(m.release_date),
    parameters: parameterCount,
    context: contextTokens,
    pricing: priceSortValue,
    downloads: m => m.downloads ?? null,
};

const TEXT_KEYS: Partial<Record<ModelSortKey, (m: Model) => string>> = {
    name: m => m.name ?? '',
    provider: m => m.provider ?? '',
    domain: m => m.domain ?? '',
    license: m => m.license?.name ?? '',
};

const collator = new Intl.Collator();

export function sortModels(list: Model[], sortKey: FilterOptions['sortKey'], direction: SortDirection = 'asc', query = ''): Model[] {
    if (sortKey === 'match') return sortByMatch('models', list, query);
    const text = TEXT_KEYS[sortKey];
    if (text) {
        const dir = direction === 'asc' ? 1 : -1;
        return [...list].sort((a, b) => dir * collator.compare(text(a), text(b)));
    }
    const value = NUMERIC_KEYS[sortKey] ?? NUMERIC_KEYS.recent!;
    const values = new Map(list.map(m => [m, value(m)]));
    return [...list].sort((a, b) => compareNumbers(values.get(a)!, values.get(b)!, direction));
}
