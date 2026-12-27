/**
 * What happens to the stored list when the user, or a late safety check, decides
 * on a flagged model. Pure functions, used by the review dialog and the sync hook.
 */
import { Model } from '../../types';
import { performMergeBatch } from '../../utils/mergeLogic';
import { unflagByHand } from '../../utils/nsfwOverride';
import { knownIds } from '../../utils/recordIds';
import { createModelMatcher } from './modelMatcher';

/** Removes the notes `filterNSFWModels` adds for the review list; they are not model data. */
function withoutReviewNotes(model: Model): Model {
    const copy: Model & { _nsfwCheck?: unknown; _filteredReason?: unknown } = { ...model };
    delete copy._nsfwCheck;
    delete copy._filteredReason;
    return copy;
}

/**
 * Store approved models and record the user's decision, so that the startup scan
 * and the next sync leave them alone. Merges into a stored copy when there is one,
 * and does not touch any other record.
 */
export function approveFlaggedModels(stored: Model[], approved: Model[]): Model[] {
    const cleaned = approved.map(model => unflagByHand(withoutReviewNotes(model)));
    const findStored = createModelMatcher(stored);
    const approvedIds = new Set(cleaned.map(model => (findStored(model) ?? model).id));
    return performMergeBatch(stored, cleaned, true).models
        .map(model => (approvedIds.has(model.id) ? unflagByHand(model) : model));
}

/**
 * Remove denied models that are already stored, and return the ids to ignore from
 * now on (all of them, for a record merged from several sources). Matches on id, repo or url only: a name match is not certain enough to
 * delete something.
 */
export function denyFlaggedModels(stored: Model[], denied: Model[]): { models: Model[]; ignoredIds: string[] } {
    const findStored = createModelMatcher(stored, { matchByName: false });
    const removed = new Set<string>();
    const ignoredIds = new Set<string>();
    for (const model of denied) {
        knownIds(model).forEach(id => ignoredIds.add(id));
        const match = findStored(model);
        if (match) {
            removed.add(match.id);
            knownIds(match).forEach(id => ignoredIds.add(id));
        }
    }
    return {
        models: removed.size > 0 ? stored.filter(model => !removed.has(model.id)) : stored,
        ignoredIds: [...ignoredIds],
    };
}

/**
 * Take back records this sync already merged and then found to be blocked.
 * `idsBeforeSync` protects everything that was stored before the sync started.
 */
export function withdrawBlockedModels(stored: Model[], blocked: Model[], idsBeforeSync: ReadonlySet<string>): Model[] {
    const isBlocked = createModelMatcher(blocked);
    return stored.filter(model => idsBeforeSync.has(model.id) || !isBlocked(model));
}
