/**
 * The search_* tools: text query, filters, order and paging over the current lists.
 *
 * Invariants:
 * - Arguments were checked in the main process (electron/mcp/check-args.js), so a value of the
 *   wrong type does not get here from an agent. The readers below ignore one that does.
 * - A model without a price or context never passes a filter on it, and `notes` says how many
 *   models were left out for that reason. Left out is not the same as "does not match".
 */
import type { EntityType, MCPServer, Model, Skill } from '../../types';
import { commercialUseOf } from '../api/utils/license-utils';
import { compareNumbers, dateValue } from '../../utils/compare';
import { getRuntimeLabel, getSetupRequirement } from '../../utils/mcpDisplay';
import { isDeprecated, isInstallable, verifiedBy } from '../../utils/mcpStatus';
import { hasCapability, ModelCapability } from '../../utils/modelCapabilities';
import { contextTokens } from '../../utils/modelNumbers';
import { priceSortValue, tokenPrices } from '../../utils/priceFormat';
import { compileSearch, searchRecords, sortByMatch } from '../../utils/searchMatch';
import { SEARCH_OPERATORS } from '../../utils/searchQuery';
import { LastValidated, modelRow, OutputOptions, serverRow, skillRow } from './agentRows';

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 200;

export type Args = Record<string, unknown>;

export const str = (args: Args, key: string): string | undefined => {
    const value = args[key];
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
};
const num = (args: Args, key: string): number | undefined => {
    const value = args[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
};
export const bool = (args: Args, key: string): boolean | undefined => {
    const value = args[key];
    return typeof value === 'boolean' ? value : undefined;
};
const strings = (args: Args, key: string): string[] => {
    const value = args[key];
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
};

export function page<T>(items: T[], args: Args) {
    const limit = Math.min(Math.max(Math.floor(num(args, 'limit') ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
    const offset = Math.max(Math.floor(num(args, 'offset') ?? 0), 0);
    return { total: items.length, offset, limit, items: items.slice(offset, offset + limit) };
}

export const sourceKeys = (source: string | undefined) => (source || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const hasSource = (record: { source: string }, wanted?: string) => !wanted || sourceKeys(record.source).includes(wanted.toLowerCase());

/** Filters in the query that were not applied, so an agent does not take the answer for a filtered one. */
function queryNotes(kind: EntityType, query: string): string[] {
    return compileSearch(kind, query).issues.map(issue => (issue.kind === 'unknown'
        ? `"${issue.text}" was searched as plain text: there is no "${issue.operator}:" filter. Filters: ${SEARCH_OPERATORS.map(o => `${o}:`).join(' ')}`
        : `"${issue.text}" was ignored: its value could not be read.`));
}

const withNotes = (notes: string[]) => (notes.length > 0 ? { notes } : {});

export function searchModels(models: Model[], args: Args, options: OutputOptions, validated: (id: string) => LastValidated | null) {
    const query = str(args, 'query') ?? '';
    const domain = str(args, 'domain');
    const provider = str(args, 'provider')?.toLowerCase();
    const source = str(args, 'source');
    const licenseType = str(args, 'license_type');
    const commercial = bool(args, 'commercial_use');
    const openWeights = bool(args, 'open_weights');
    const minDownloads = num(args, 'min_downloads');
    const minContext = num(args, 'min_context');
    const maxPrice = num(args, 'max_input_price');
    const capabilities = strings(args, 'capabilities') as ModelCapability[];
    const search = compileSearch('models', query);
    const sort = str(args, 'sort') ?? (search.ranked ? 'match' : 'downloads');

    const hits: Model[] = [];
    let unknown = 0;
    for (const m of models) {
        const inQuery = search.matches(m);
        if (!inQuery && !search.unknown(m)) continue;
        if ((domain && m.domain !== domain)
            || (provider && !(m.provider || '').toLowerCase().includes(provider))
            || !hasSource(m, source)
            || (licenseType && m.license?.type !== licenseType)
            || (commercial !== undefined && commercialUseOf(m.license) !== commercial)
            || (openWeights !== undefined && (m.hosting?.weights_available === true) !== openWeights)
            || (minDownloads !== undefined && (m.downloads ?? 0) < minDownloads)
            || !capabilities.every(capability => hasCapability(m, capability))) continue;
        const price = maxPrice === undefined ? undefined : tokenPrices(m)?.input ?? null;
        const context = minContext === undefined ? undefined : contextTokens(m);
        if ((typeof price === 'number' && price > maxPrice!) || (typeof context === 'number' && context < minContext!)) continue;
        if (!inQuery || price === null || context === null) unknown++;
        else hits.push(m);
    }

    const prices = sort === 'price' ? new Map(hits.map(m => [m, priceSortValue(m)])) : null;
    const sorted = sort === 'match' ? sortByMatch('models', hits, query) : hits.sort((a, b) => {
        if (prices) return compareNumbers(prices.get(a)!, prices.get(b)!, 'asc');
        if (sort === 'name') return a.name.localeCompare(b.name);
        if (sort === 'release_date') return (b.release_date || '').localeCompare(a.release_date || '');
        return (b.downloads ?? 0) - (a.downloads ?? 0);
    });
    const unpriced = prices ? hits.filter(m => prices.get(m) === null).length : 0;
    const result = page(sorted, args);
    return {
        ...result,
        items: result.items.map(m => modelRow(m, options, validated(m.id))),
        ...withNotes([
            ...queryNotes('models', query),
            ...(unknown > 0 ? [`${unknown} more models fit the other filters, but the price, context or size you filter on is not known for them. They are not in the results.`] : []),
            ...(unpriced > 0 ? [`${unpriced} of these models have no known token price. They come last.`] : []),
        ]),
    };
}

export function searchServers(servers: MCPServer[], args: Args, options: OutputOptions) {
    const query = str(args, 'query') ?? '';
    const source = str(args, 'source');
    const runs = str(args, 'runs');
    const runtime = str(args, 'runtime');
    const setup = str(args, 'setup');
    const verified = bool(args, 'verified');
    const installable = bool(args, 'installable');
    const fits = searchRecords('mcp', servers, query).filter(s =>
        hasSource(s, source)
        && (!runs || getRuntimeLabel(s).kind === runs)
        && (!runtime || getRuntimeLabel(s).detail === runtime)
        && (!setup || getSetupRequirement(s) === setup)
        && (verified === undefined || (verifiedBy(s).length > 0) === verified)
        && (installable === undefined || isInstallable(s) === installable));
    const hits = bool(args, 'include_deprecated') ? fits : fits.filter(s => !isDeprecated(s));
    // Without words every record scores the same, and the most downloaded come first.
    const result = page(sortByMatch('mcp', hits, query), args);
    const hidden = fits.length - hits.length;
    return {
        ...result,
        items: result.items.map(s => serverRow(s, options)),
        ...withNotes([
            ...queryNotes('mcp', query),
            ...(hidden > 0 ? [`${hidden} deprecated servers are not shown. Pass include_deprecated: true to see them.`] : []),
        ]),
    };
}

export function searchSkills(skills: Skill[], args: Args, options: OutputOptions) {
    const query = str(args, 'query') ?? '';
    const type = str(args, 'type');
    const source = str(args, 'source');
    const sort = str(args, 'sort');
    const hits = searchRecords('skills', skills, query).filter(s => (!type || s.type === type) && hasSource(s, source));
    const sorted = sort === 'name' ? hits.slice().sort((a, b) => a.name.localeCompare(b.name))
        : sort === 'updated_at' ? hits.slice().sort((a, b) => compareNumbers(dateValue(a.updated_at), dateValue(b.updated_at), 'desc'))
            : sortByMatch('skills', hits, query);
    const result = page(sorted, args);
    return { ...result, items: result.items.map(s => skillRow(s, options)), ...withNotes(queryNotes('skills', query)) };
}
