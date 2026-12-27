/**
 * The gate every record passes before a sync may show or store it.
 *
 * It runs on each source's result, before `onModelsUpdate`, because that
 * callback merges straight into the database: anything let through is stored.
 *
 * Invariants:
 *  - Ignored models (deleted or denied by the user) are dropped everywhere,
 *    including from the list of models to review.
 *  - A model the user already decided on (`nsfwOverride`) is never blocked,
 *    tagged or put up for review again. If the decision was "safe", the source's
 *    own nsfw mark is removed so that a merge cannot bring it back.
 *  - With filtering off nothing is blocked; matches are only tagged.
 */
import { Model } from '../../types';
import { applyCorporateFiltering } from '../api/filtering';
import { clearNsfw, isMarkedNsfw } from '../../utils/nsfwOverride';
import { createModelMatcher } from './modelMatcher';
import type { SyncOptions, SyncResult } from './SyncTypes';

/** Drops models the user deleted or denied. Older entries hold a URL instead of an id. */
export function withoutIgnored(models: Model[], ignoredModels: readonly string[] | undefined): Model[] {
    if (!ignoredModels || ignoredModels.length === 0) return models;
    const ignored = new Set(ignoredModels);
    return models.filter(m => !ignored.has(m.id) && !(m.url && ignored.has(m.url)));
}

export interface GateResult {
    complete: Model[];
    flagged: Model[];
    /** Records dropped because the user deleted or denied them earlier. */
    ignored: number;
}

export type SourceGate = (result: SyncResult) => GateResult;

export function createSourceGate(options: SyncOptions): SourceGate {
    const findDecided = createModelMatcher((options.knownModels ?? []).filter(m => m.nsfwOverride));

    return result => {
        const complete = withoutIgnored(result.complete ?? [], options.ignoredModels);
        const sourceFlagged = withoutIgnored(result.flagged ?? [], options.ignoredModels);

        const decided: Model[] = [];
        const undecided: Model[] = [];
        for (const model of complete) {
            const decision = findDecided(model)?.nsfwOverride;
            if (!decision) undecided.push(model);
            else decided.push(decision === 'safe' && isMarkedNsfw(model) ? clearNsfw(model) : model);
        }

        const checked = applyCorporateFiltering(
            undecided,
            options.enableNSFWFiltering ?? false,
            options.logNSFWAttempts,
            options.customNSFWKeywords
        );

        return {
            complete: [...decided, ...checked.complete],
            flagged: [...sourceFlagged.filter(m => !findDecided(m)), ...checked.flagged],
            ignored: (result.complete ?? []).length - complete.length,
        };
    };
}
