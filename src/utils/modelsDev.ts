/** The rule for models.dev records in a merge: they fill blanks and never replace a fact from another source. */
import { UNKNOWN_LICENSE } from '../services/api/utils/license-utils';
import type { Model } from '../types';
import { realSources } from './agentSource';

export const MODELS_DEV = 'models.dev';

/**
 * `incoming` without the facts that `existing` already has. Everything else is returned as it came,
 * also a second pull for a record that only models.dev knows.
 */
export function asSupplement(existing: Model, incoming: Model, hasLicense: boolean): Model {
    if (incoming.source !== MODELS_DEV || realSources(existing.source).every(source => source === MODELS_DEV)) return incoming;
    const known = (value?: string | number | null) => value !== null && value !== undefined && !/^(0|unknown|n\/a|none|-|)$/i.test(String(value).trim());
    return {
        ...incoming,
        description: known(existing.description) ? null : incoming.description,
        context_window: known(existing.context_window) ? null : incoming.context_window,
        max_output: known(existing.max_output) ? null : incoming.max_output,
        knowledge_cutoff: known(existing.knowledge_cutoff) ? null : incoming.knowledge_cutoff,
        data_provenance: known(existing.data_provenance) ? null : incoming.data_provenance,
        indemnity: existing.indemnity,
        license: hasLicense ? UNKNOWN_LICENSE : incoming.license,
    };
}
