/**
 * Merges the price lists of two records for the same model.
 *
 * A source that sends a new price replaces its own old one, so the table and
 * the comparison show what the model costs now. Prices from other sources stay.
 *
 * Two entries are the same price line when model label, unit, currency and
 * source URL agree. A plan ("Plus" and "Pro", both per month) or an entry with
 * no model label is told apart by its notes as well: nothing else names it.
 * Notes are left out otherwise, because some sources repeat the amount there.
 *
 * OpenRouter sends a model with all its variants (free, batch, TEE) at once, so a
 * stored variant price that is missing from a new list has been withdrawn.
 */
import { Pricing } from '../types';
import { openRouterPage } from './openRouterVariants';

const text = (value?: string | null): string => (value ?? '').trim().toLowerCase();

const priceLine = (p: Pricing): string => [
    text(p.model),
    text(p.unit),
    text(p.currency) || 'usd',
    text(p.url),
    p.flat != null || !p.model ? text(p.notes) : '',
].join('|');

const sameAmounts = (a: Pricing, b: Pricing): boolean =>
    (a.input ?? null) === (b.input ?? null) && (a.output ?? null) === (b.output ?? null) && (a.flat ?? null) === (b.flat ?? null);

/** Entries grouped by price line, without exact repeats. */
function groupByLine(pricing: Pricing[]): Map<string, Pricing[]> {
    const groups = new Map<string, Pricing[]>();
    for (const entry of pricing) {
        const key = priceLine(entry);
        const group = groups.get(key);
        if (!group) groups.set(key, [entry]);
        else if (!group.some(p => sameAmounts(p, entry))) group.push(entry);
    }
    return groups;
}

/** Stored prices without the variants that OpenRouter no longer offers. */
function dropWithdrawnVariants(existing: Pricing[], incoming: Pricing[]): Pricing[] {
    const pages = incoming.map(p => openRouterPage(p.url));
    const listed = new Set(pages.filter(p => p && !p.isVariant).map(p => p!.page));
    const offered = new Set(incoming.map(p => text(p.url)));
    return existing.filter(price => {
        const page = openRouterPage(price.url);
        return !page?.isVariant || !listed.has(page.page) || offered.has(text(price.url));
    });
}

/** Existing order is kept; a replaced line keeps its place, new lines go last. */
export function mergePricing(existing: Pricing[] | null | undefined, incoming: Pricing[] | null | undefined): Pricing[] {
    const lines = groupByLine(dropWithdrawnVariants(existing || [], incoming || []));
    for (const [key, group] of groupByLine(incoming || [])) lines.set(key, group);
    return Array.from(lines.values()).flat();
}
