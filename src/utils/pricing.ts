import { safeText } from '../i18n/safeText';
import { Model } from '../types';
import { CurrencyCode, formatCurrency } from './currency';
import { dateValue } from './compare';
import { formatReleaseDateValue } from './format';
import { parsePriceUnit } from './priceUnits';

/** The parts of a price entry these helpers read. Imported data may leave any of them out. */
interface PriceLike {
    unit?: string | null;
    input?: number | null;
    output?: number | null;
    flat?: number | null;
}

/** True for a plan paid per period, not per use. */
export const isSubscriptionPricing = (pricing: PriceLike): boolean =>
    parsePriceUnit(pricing.unit).kind === 'subscription';

/**
 * The amount per 1M tokens. The unit alone decides the scale (./priceUnits).
 * An amount that is not priced by the token comes back unchanged.
 */
export const toPerMillion = (amount: number, unit?: string | null): number => {
    const parsed = parsePriceUnit(unit);
    return parsed.kind === 'token' ? amount * parsed.perMillion : amount;
};

/**
 * Formats API pricing for enterprise display.
 */
export const formatEnterprisePricing = (inputCost: number, outputCost: number | null, currency: CurrencyCode): string => {
    if (outputCost !== null) {
        // Show blended cost (3:1 ratio input:output is typical)
        const blendedCost = (inputCost * 3 + outputCost) / 4;
        return formatCurrency(blendedCost, currency);
    }
    return formatCurrency(inputCost, currency);
};

/**
 * Gets the pricing type for a pricing entry.
 */
export const getPricingType = (pricing: PriceLike): 'API' | 'Subscription' | 'Variable' => {
    if (pricing.input != null || pricing.output != null) {
        return 'API';
    }
    if (pricing.flat != null) {
        const { kind } = parsePriceUnit(pricing.unit);
        if (kind === 'subscription') return 'Subscription';
        return kind === 'other' ? 'Variable' : 'API';
    }
    return 'Variable';
};

/**
 * Splits pricing entries into the three groups the detail panel shows.
 * Every entry lands in exactly one group; order within a group is kept.
 */
export const groupPricingByType = <T extends PriceLike>(pricing: T[] | null | undefined): { apiPricing: T[]; subPricing: T[]; otherPricing: T[] } => {
    const all = pricing || [];
    return {
        apiPricing: all.filter(p => getPricingType(p) === 'API'),
        subPricing: all.filter(p => getPricingType(p) === 'Subscription'),
        otherPricing: all.filter(p => !['API', 'Subscription'].includes(getPricingType(p))),
    };
};

/** Text for the release-date cell. The date decides; a stale tag cannot hide a model that is out. */
export const formatReleaseDate = (model: Model, now = new Date()) => {
    const released = dateValue(model.release_date);
    if (released !== null && released > now.getTime()) return safeText('table.unreleased', 'Unreleased');

    // Delegate to the shared formatter so every entity table renders dates
    // identically.
    return formatReleaseDateValue(model.release_date);
};
