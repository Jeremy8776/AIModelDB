/**
 * Repairs known damage in models saved by older versions. Runs on every load.
 *
 * Invariants:
 *  - Only a value that is certain is changed; anything doubtful is left alone.
 *  - Running it twice gives the same result as running it once.
 *  - A record that needs nothing comes back as the same object, so the next save
 *    does not rewrite it.
 *
 * The price damage: a load step used to turn every empty amount into 0. A plan
 * at 20 a month gained "input 0, output 0" and read as a free API price. A token
 * price saved without a unit gained "flat 0" and the unit "month".
 */
import { isInventedCivitaiModel } from '../services/api/fetchers/image-platforms/civitai';
import { repairLicense } from '../services/api/utils/license-repair';
import { Model, Pricing } from '../types';
import { repairInflatedDownloads } from './downloadStats';
import { parsePriceUnit } from './priceUnits';
import { isLeftoverRow, repairStoredFacts } from './storedFactsRepair';

const amountOf = (value: unknown): number | null => {
    if (value === null || value === undefined || value === '') return null;
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : null;
};

function repairPrice(stored: Pricing): Pricing {
    let input = amountOf(stored.input);
    let output = amountOf(stored.output);
    let flat = amountOf(stored.flat);
    let unit = stored.unit;
    const currency = typeof stored.currency === 'string' && stored.currency ? stored.currency : 'USD';

    if (parsePriceUnit(unit).kind === 'subscription') {
        if (flat && input === 0 && output === 0) {
            input = null;
            output = null;
        } else if (flat === 0 && (input || output)) {
            flat = null;
            unit = undefined;
        }
    } else if (flat !== null && !unit && input === null && output === null) {
        unit = 'month'; // an amount with neither a unit nor in/out prices is a plan
    } else if (flat === 0 && (input || output)) {
        flat = null;
    }

    const same = input === (stored.input ?? null) && output === (stored.output ?? null) && flat === (stored.flat ?? null)
        && unit === stored.unit && currency === stored.currency;
    return same ? stored : { ...stored, input, output, flat, unit, currency };
}

export function repairStoredModel(model: Model): Model {
    const fixed = repairLicense(repairStoredFacts(repairInflatedDownloads(model)));
    if (!Array.isArray(fixed.pricing)) return fixed;
    const pricing = fixed.pricing.filter(p => p && typeof p === 'object').map(repairPrice);
    const same = pricing.length === fixed.pricing.length && pricing.every((p, i) => p === fixed.pricing![i]);
    return same ? fixed : { ...fixed, pricing };
}

/**
 * The stored list, repaired, without the three Civitai models an old version made up and the
 * rows that were never models of their own (see isLeftoverRow).
 * Comes back as the same array when nothing needed a repair.
 */
export function restoreStoredModels(stored: Model[]): Model[] {
    const models = stored.filter(model => !isInventedCivitaiModel(model) && !isLeftoverRow(model)).map(repairStoredModel);
    return models.length === stored.length && models.every((model, i) => model === stored[i]) ? stored : models;
}
