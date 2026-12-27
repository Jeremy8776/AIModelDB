/** Which records an AI validation run covers: the filter, order and limit from the validation window. */
import type { Model } from "../types";
import { isUnknownLicense } from "./api/utils/license-utils";

export type MissingField = 'parameters' | 'license' | 'release_date' | 'description' | 'provider';
export type TargetOrder = 'recent' | 'oldest' | 'incomplete';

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

export function missingFields(model: Model): MissingField[] {
    const missing: MissingField[] = [];
    if (!model.provider) missing.push('provider');
    if (!model.description) missing.push('description');
    if (!model.parameters) missing.push('parameters');
    if (isUnknownLicense({ name: model.license?.name })) missing.push('license');
    if (!model.release_date) missing.push('release_date');
    return missing;
}

/** `matches` is the number before the limit. */
export function selectTargets(models: Model[], filter: TargetFilter): { targets: Model[]; matches: number } {
    const candidates = models
        .filter(model => filter.provider === 'all' || providerOf(model) === filter.provider)
        .map(model => ({ model, missing: missingFields(model) }))
        .filter(({ missing }) => missing.length > 0 && (filter.missing.length === 0 || filter.missing.some(field => missing.includes(field))));

    const time = ({ model }: { model: Model }) => Date.parse(model.release_date || model.updated_at || '') || 0;
    candidates.sort((a, b) => filter.order === 'recent' ? time(b) - time(a)
        : filter.order === 'oldest' ? time(a) - time(b)
            : b.missing.length - a.missing.length);

    const targets = candidates.map(({ model }) => model);
    return { targets: filter.limit === null ? targets : targets.slice(0, filter.limit), matches: targets.length };
}
