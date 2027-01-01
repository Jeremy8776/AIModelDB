/**
 * Says whose price an entry is, and when it was read.
 *
 * A model can carry prices from its maker and from hosts, and they differ by up to 20 times.
 * An entry without a source (typed in, imported or added by an agent) stays without one.
 */
import type { Model, Pricing } from '../types';
import { openRouterPage } from './openRouterVariants';

/** Marks the prices a source just sent. A source that names itself on the entry is kept. */
export function stampPrices(model: Model, today = new Date()): Model {
    if (!model.pricing?.length) return model;
    const checkedAt = today.toISOString().slice(0, 10);
    return { ...model, pricing: model.pricing.map(price => ({ ...price, source: price.source || model.source, checkedAt })) };
}

/** Prices stored before sources were kept still show where they came from, by their link. */
export const priceSourceOf = (price: Pricing): string | null =>
    price.source || (openRouterPage(price.url) ? 'OpenRouter' : null);
