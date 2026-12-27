/**
 * The optional AI safety check: a second opinion on models that passed the
 * keyword filter (services/sync/sourceGate.ts).
 *
 * It can cost the user money, so every condition must hold before a request goes out:
 *  - NSFW blocking is on, and the user opted in (`aiSafetyCheck`);
 *  - only models that are not stored yet are sent;
 *  - the user saw the number of models and agreed (`onConfirmLLMCheck`). Without
 *    a way to ask, nothing is sent.
 */
import { Model } from "../../types";
import { SyncOptions, SyncCallbacks } from "./SyncTypes";
import { applyCorporateFilteringAsync, LLM_CHECK_BATCH_SIZE, pickSafetyProvider } from "../api/filtering";
import { createModelMatcher } from "./modelMatcher";
import { raceAbort } from "./syncSession";

/** Rough time for one request, for the estimate shown to the user. */
const MS_PER_REQUEST = 2000;

export interface AiSafetyResult {
    complete: Model[];
    flagged: Model[];
    warnings: string[];
}

export async function runAiSafetyCheck(
    models: Model[],
    options: SyncOptions,
    callbacks: SyncCallbacks = {}
): Promise<AiSafetyResult> {
    const { onLog, onProgress, abortSignal, skipSignal, onConfirmLLMCheck } = callbacks;
    const unchecked: AiSafetyResult = { complete: models, flagged: [], warnings: [] };
    if (!options.enableNSFWFiltering || options.aiSafetyCheck !== true) return unchecked;

    const isKnown = createModelMatcher(options.knownModels ?? []);
    const candidates = models.filter(model => !isKnown(model));
    if (candidates.length === 0) return unchecked;

    const provider = pickSafetyProvider(options.apiConfig);
    if (!provider) {
        return { ...unchecked, warnings: ['No AI provider is switched on, so new models were not checked.'] };
    }
    if (!onConfirmLLMCheck) return unchecked;

    const requests = Math.ceil(candidates.length / LLM_CHECK_BATCH_SIZE);
    const agreed = await raceAbort(onConfirmLLMCheck(candidates.length, requests * MS_PER_REQUEST), abortSignal);
    if (!agreed) {
        onLog?.('AI safety check: skipped by the user');
        return unchecked;
    }

    onLog?.(`AI safety check: sending ${candidates.length} new models to ${provider.key}...`);
    const result = await applyCorporateFilteringAsync(candidates, provider, {
        abortSignal,
        skipSignal,
        onProgress: (current, total) => onProgress?.({ current, total, source: 'AI safety check' }),
    });
    onLog?.(`AI safety check: flagged ${result.flagged.length} of ${candidates.length} models`);

    const flaggedIds = new Set(result.flagged.map(model => model.id));
    const failed = abortSignal?.aborted ? 0 : result.failedBatches;
    return {
        complete: models.filter(model => !flaggedIds.has(model.id)),
        flagged: result.flagged,
        warnings: failed > 0
            ? [`${failed} of ${result.batches} requests failed. The models in them were kept without an AI check.`]
            : [],
    };
}
