/**
 * The one place that turns a stored price entry into numbers and text. The
 * table, the comparison and the detail panel all use it, so a model shows the
 * same price everywhere, always with its unit.
 *
 * Invariants:
 *  - Token prices are always given per 1M tokens (units: see ./priceUnits).
 *  - A price of zero reads "Free".
 *  - A blended price is labelled as blended, never as the input price.
 *  - Amounts are in the currency the caller asked for.
 */
import type { TFunction } from 'i18next';
import type { Model, Pricing } from '../types';
import { convertCurrency, CurrencyCode, detectCurrency, formatCurrency } from './currency';
import { openRouterPage } from './openRouterVariants';
import { parsePriceUnit, PriceUnit } from './priceUnits';

export interface PriceView {
    unit: PriceUnit;
    input: number | null;
    output: number | null;
    flat: number | null;
    /** 3 parts input to 1 part output, a typical mix. Null unless both are known. */
    blended: number | null;
}

const amountOf = (value: unknown): number | null => {
    if (value === null || value === undefined || value === '') return null;
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : null;
};

/** The amounts of a price entry in `currency`, or null when it holds none. */
export function readPrice(pricing: Pricing | null | undefined, currency: CurrencyCode): PriceView | null {
    if (!pricing) return null;
    const unit = parsePriceUnit(pricing.unit);
    const scale = unit.kind === 'token' ? unit.perMillion : 1;
    const from = detectCurrency(pricing);
    const read = (value: unknown): number | null => {
        const amount = amountOf(value);
        return amount === null ? null : convertCurrency(amount * scale, from, currency);
    };
    const input = read(pricing.input);
    const output = read(pricing.output);
    const flat = read(pricing.flat);
    if (input === null && output === null && flat === null) return null;
    return { unit, input, output, flat, blended: input !== null && output !== null ? (input * 3 + output) / 4 : null };
}

/** What input costs that the host already has in its cache, and filling that cache. Per 1M tokens. */
export function readCachePrices(pricing: Pricing, currency: CurrencyCode): { read: number | null; write: number | null } | null {
    const unit = parsePriceUnit(pricing.unit);
    if (unit.kind !== 'token') return null;
    const read = (value: unknown): number | null => {
        const amount = amountOf(value);
        return amount === null ? null : convertCurrency(amount * unit.perMillion, detectCurrency(pricing), currency);
    };
    const prices = { read: read(pricing.cacheRead), write: read(pricing.cacheWrite) };
    return prices.read === null && prices.write === null ? null : prices;
}

export interface PriceText {
    /** Badge text with the unit: "$6.00/1M blended", "$20.00/mo". */
    short: string;
    /** Every amount, without the unit: "$3.00 input / $15.00 output". */
    amounts: string;
    /** "per 1M tokens", "per image", or '' when the basis is unknown. */
    unit: string;
}

export function formatPrice(view: PriceView, currency: CurrencyCode, t: TFunction): PriceText {
    const money = (amount: number) => formatCurrency(amount, currency);
    const { unit, input, output, flat, blended } = view;
    if ([input, output, flat].every(amount => !amount)) {
        const free = t('comparison.free', { defaultValue: 'Free' });
        return { short: free, amounts: free, unit: '' };
    }

    const amounts = input !== null && output !== null
        ? t('pricing.inputOutput', { defaultValue: '{{input}} input / {{output}} output', input: money(input), output: money(output) })
        : input !== null
            ? t('pricing.inputOnly', { defaultValue: '{{price}} input', price: money(input) })
            : output !== null
                ? t('pricing.outputOnly', { defaultValue: '{{price}} output', price: money(output) })
                : money(flat ?? 0);

    if (unit.kind === 'token') {
        const perMillion = t('pricing.perMillionTokens', { defaultValue: 'per 1M tokens' });
        if (blended !== null) {
            return { short: t('pricing.blendedShort', { defaultValue: '{{price}}/1M blended', price: money(blended) }), amounts, unit: perMillion };
        }
        if (input !== null) {
            return { short: t('pricing.inputShort', { defaultValue: '{{price}}/1M input', price: money(input) }), amounts, unit: perMillion };
        }
        if (output !== null) {
            return { short: t('pricing.outputShort', { defaultValue: '{{price}}/1M output', price: money(output) }), amounts, unit: perMillion };
        }
        return { short: t('pricing.tokensShort', { defaultValue: '{{price}}/1M tokens', price: money(flat ?? 0) }), amounts, unit: perMillion };
    }

    const main = blended === null ? money(flat ?? input ?? output ?? 0) : amounts;
    if (unit.kind === 'subscription') {
        const yearly = unit.period === 'year';
        return {
            short: yearly
                ? t('pricing.perYearShort', { defaultValue: '{{price}}/yr', price: main })
                : t('pricing.perMonthShort', { defaultValue: '{{price}}/mo', price: main }),
            amounts,
            unit: yearly ? t('pricing.perYear', { defaultValue: 'per year' }) : t('pricing.perMonth', { defaultValue: 'per month' }),
        };
    }
    // "usage" is the importer's word for "no unit given", so it says nothing.
    if (unit.label === 'usage') return { short: main, amounts, unit: '' };
    return unit.kind === 'usage'
        ? { short: `${main}/${unit.label}`, amounts, unit: t('pricing.perUnit', { defaultValue: 'per {{unit}}', unit: unit.label }) }
        : { short: `${main} (${unit.label})`, amounts, unit: unit.label };
}

const isSubscription = (p: Pricing): boolean => parsePriceUnit(p.unit).kind === 'subscription';
const hasAmount = (p: Pricing): boolean => [p.input, p.output, p.flat].some(value => amountOf(value) !== null);

/**
 * The pay-per-use entry that stands for the model: the price of the maker, else the first
 * token price, else the first other one. A free, batch or TEE offer only counts when there is no standard price.
 */
export function mainApiPrice(model: Pick<Model, 'pricing'>): Pricing | undefined {
    const all = (model.pricing || []).filter(p => hasAmount(p) && !isSubscription(p));
    const standard = all.filter(p => !openRouterPage(p.url)?.isVariant);
    const entries = standard.length > 0 ? standard : all;
    return entries.find(p => p.byMaker) ?? entries.find(p => parsePriceUnit(p.unit).kind === 'token') ?? entries[0];
}

export function mainSubscription(model: Pick<Model, 'pricing'>): Pricing | undefined {
    return (model.pricing || []).find(p => hasAmount(p) && isSubscription(p));
}

/** USD per 1M tokens, in and out. Null when the model has no token price. A flat token price counts for both. */
export function tokenPrices(model: Pick<Model, 'pricing'>): { input: number | null; output: number | null } | null {
    const view = readPrice(mainApiPrice(model), 'USD');
    if (!view || view.unit.kind !== 'token') return null;
    // Per-token prices times a million leave tails such as 0.15000000000000002.
    const clean = (amount: number | null) => (amount === null ? null : Number(amount.toPrecision(6)));
    return { input: clean(view.input ?? view.flat), output: clean(view.output ?? view.flat) };
}

/**
 * Sort value for the price column: USD per 1M tokens, the number the badge
 * shows. Null when the model has no token price. A plan or a price per image
 * cannot be ranked against it.
 */
export function priceSortValue(model: Pick<Model, 'pricing'>): number | null {
    const view = readPrice(mainApiPrice(model), 'USD');
    if (!view || view.unit.kind !== 'token') return null;
    return view.blended ?? view.input ?? view.flat ?? view.output;
}
