/**
 * Pure edits to a model's NSFW state (`isNSFWFlagged`, the `nsfw` tag and the
 * user's own decision, `nsfwOverride`).
 *
 * Invariants:
 *  - The flag and the tag always change together. The "Hide NSFW" filter reads
 *    both, so a leftover tag would keep an unflagged model hidden.
 *  - `nsfwOverride` is written only by the hand functions. Automatic checks
 *    (startup scan, sync safety check) skip every record that has one.
 */
import { Model } from '../types';

const NSFW_TAG = 'nsfw';
const isNsfwTag = (tag: unknown) => String(tag).toLowerCase() === NSFW_TAG;

/** True when the record carries the flag or the tag. */
export const isMarkedNsfw = (model: Model): boolean =>
    Boolean(model.isNSFWFlagged) || (model.tags ?? []).some(isNsfwTag);

/** Automatic result: flagged. Does not record a user decision. */
export const markNsfw = (model: Model): Model => ({
    ...model,
    isNSFWFlagged: true,
    tags: (model.tags ?? []).some(isNsfwTag) ? model.tags : [...(model.tags ?? []), NSFW_TAG],
});

/** Automatic result: not flagged. Does not record a user decision. */
export const clearNsfw = (model: Model): Model => ({
    ...model,
    isNSFWFlagged: false,
    tags: (model.tags ?? []).filter(tag => !isNsfwTag(tag)),
});

/** The user flagged this model. */
export const flagByHand = (model: Model): Model => ({ ...markNsfw(model), nsfwOverride: 'flagged' });

/** The user said this model is fine (unflagged it, or approved it after a block). */
export const unflagByHand = (model: Model): Model => ({ ...clearNsfw(model), nsfwOverride: 'safe' });

/**
 * Apply scan results (model id to "is NSFW") to the current list. Only the flag
 * and the tag change, so edits made while the scan ran are kept.
 */
export function applyScanResults(models: Model[], results: ReadonlyMap<string, boolean>): Model[] {
    return models.map(model => {
        const isNSFW = results.get(model.id);
        if (isNSFW === undefined || model.nsfwOverride || isNSFW === isMarkedNsfw(model)) return model;
        return isNSFW ? markNsfw(model) : clearNsfw(model);
    });
}

/** Older versions stored this as a keyword when the user gave no reason. */
const PLACEHOLDER_KEYWORD = '[visual-content]';

/** Usable custom keywords: no blanks (a blank matches everything) and no placeholder. */
export const cleanNsfwKeywords = (keywords: readonly string[] | undefined): string[] =>
    (keywords ?? []).filter(keyword => {
        const text = String(keyword ?? '').trim();
        return text !== '' && text.toLowerCase() !== PLACEHOLDER_KEYWORD;
    });
