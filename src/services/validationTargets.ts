/** Which records an AI validation run covers: the filter, order and limit from the validation window. */
import type { Model } from "../types";
import { missingModelFields, type MissingField } from "../utils/missingFields";

/** 'popular' is by downloads: a filled field helps most where most people look. */
export type TargetOrder = 'popular' | 'recent' | 'oldest' | 'incomplete';

export interface TargetFilter {
    /** 'all', or a provider name. Records without a provider are under "Unknown". */
    provider: string;
    /** Keep records that miss any of these. Empty: keep all incomplete records. */
    missing: MissingField[];
    order: TargetOrder;
    /** Most records to take, or null for all. */
    limit: number | null;
}

export const providerOf = (model: Model) => model.provider || 'Unknown';

/** `matches` is the number before the limit. */
export function selectTargets(models: Model[], filter: TargetFilter): { targets: Model[]; matches: number } {
    const candidates = models
        .filter(model => filter.provider === 'all' || providerOf(model) === filter.provider)
        .map(model => ({ model, missing: missingModelFields(model) }))
        .filter(({ missing }) => missing.length > 0 && (filter.missing.length === 0 || filter.missing.some(field => missing.includes(field))));

    const time = ({ model }: { model: Model }) => Date.parse(model.release_date || model.updated_at || '') || 0;
    candidates.sort((a, b) => filter.order === 'popular' ? (b.model.downloads ?? 0) - (a.model.downloads ?? 0)
        : filter.order === 'recent' ? time(b) - time(a)
        : filter.order === 'oldest' ? time(a) - time(b)
            : b.missing.length - a.missing.length);

    const targets = candidates.map(({ model }) => model);
    return { targets: filter.limit === null ? targets : targets.slice(0, filter.limit), matches: targets.length };
}
