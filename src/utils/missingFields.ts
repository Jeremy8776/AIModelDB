/**
 * The one rule for an "incomplete" model. The Validate window, the console log and the agent
 * tools all use it, so they count the same records.
 *
 * A placeholder licence ("Unknown", "Open Weights", "other") counts as missing, because it says
 * nothing about the terms. Parameters and a context window are expected of every chat-style
 * domain, but a computer vision model filed under VLM (ResNet) has no context window to find.
 * A date of the last update stands in for a release date, as it does in the table.
 */
import { isLanguageDomain, type Model } from '../types';
import { isVisionOnly } from '../services/api/utils/domain-utils';
import { isPlaceholderLicense } from './mergeLogic';

export const MISSING_MODEL_FIELDS = ['provider', 'description', 'license', 'parameters', 'context_window', 'release_date', 'tags'] as const;
export type MissingField = (typeof MISSING_MODEL_FIELDS)[number];

export function missingModelFields(model: Model): MissingField[] {
    const missing: MissingField[] = [];
    if (!model.provider) missing.push('provider');
    if (!model.description) missing.push('description');
    if (isPlaceholderLicense(model.license)) missing.push('license');
    if (!model.parameters && (isLanguageDomain(model.domain) || model.domain === 'ImageGen')) missing.push('parameters');
    if (!model.context_window && isLanguageDomain(model.domain)
        && !(model.domain === 'VLM' && isVisionOnly(model.name, model.tags))) missing.push('context_window');
    if (!model.release_date && !model.updated_at) missing.push('release_date');
    if (!model.tags || model.tags.length === 0) missing.push('tags');
    return missing;
}
