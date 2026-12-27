/**
 * Runs an AI validation over a list of records, one batch at a time.
 *
 * No React and no database here: `applyRows` gets the rows of each batch as soon as they
 * arrive, so finished work is kept when a later batch fails or the user stops the run.
 * Records without a usable answer are counted as errors, never as validated.
 */
import type { Model } from "../types";
import type { ValidationSummary, ValidationUpdateEvent } from "../types/validation";
import { SYSTEM_PROMPT_VALIDATION, SYSTEM_PROMPT_VALIDATION_SHORT } from "../constants/prompts";
import { ProviderError, callProviderReply, type SelectedProvider } from "./api/providers";
import { raceAbort } from "./sync/syncSession";
import { ValidationRow, createDatabaseValidationPrompt, parseValidationReply } from "./validation";
import { planBatches } from "./validationPlan";

export type AskProvider = (batch: Model[], provider: SelectedProvider, signal: AbortSignal) => Promise<{ text: string; truncated: boolean }>;

export interface ValidationRunOptions {
    models: Model[];
    provider: SelectedProvider;
    /** Most records in one request. The model's output limit can make it smaller. */
    batchSize?: number;
    pauseMs?: number;
    /** 0 or missing: no limit. */
    maxBatches?: number;
    signal: AbortSignal;
    /** Merges the rows into the database and returns what changed. */
    applyRows: (rows: Map<string, ValidationRow>) => Promise<ValidationUpdateEvent[]>;
    onProgress?: (done: number, total: number) => void;
    describeError?: (error: unknown) => string;
    ask?: AskProvider;
}

/** After this many failures in a row, stop: the rest would very likely fail too. */
const MAX_FAILURES_IN_A_ROW = 3;

export function createEmptySummary(totalModels = 0): ValidationSummary {
    return {
        totalModels,
        modelsUpdated: 0,
        fieldsUpdated: { description: 0, parameters: 0, context_window: 0, license: 0, release_date: 0, tags: 0, pricing: 0, other: 0 },
        updates: [],
        errors: 0,
        webSearchUsed: false,
    };
}

function addChanges(summary: ValidationSummary, changes: ValidationUpdateEvent[]): void {
    for (const change of changes) {
        summary.updates.push(change);
        const field = change.field as keyof ValidationSummary['fieldsUpdated'];
        summary.fieldsUpdated[field in summary.fieldsUpdated ? field : 'other']++;
    }
    summary.modelsUpdated += new Set(changes.map(change => change.modelId)).size;
}

const askProvider: AskProvider = (batch, { key, cfg, webSearch }, signal) => callProviderReply(
    key, cfg,
    webSearch ? SYSTEM_PROMPT_VALIDATION : SYSTEM_PROMPT_VALIDATION_SHORT,
    createDatabaseValidationPrompt(batch, { webSearch }),
    { signal }
);

export async function runValidation({
    models, provider, batchSize, pauseMs = 0, maxBatches = 0, signal, applyRows, onProgress,
    describeError = error => (error instanceof Error ? error.message : String(error)),
    ask = askProvider,
}: ValidationRunOptions): Promise<ValidationSummary> {
    const summary = createEmptySummary(models.length);
    summary.webSearchUsed = provider.webSearch;

    const queue = planBatches(models, provider, batchSize);
    if (maxBatches > 0) queue.splice(maxBatches);
    const total = queue.reduce((sum, batch) => sum + batch.length, 0);
    let done = 0;
    let failuresInARow = 0;

    const fail = (count: number, error: unknown) => {
        summary.errors += count;
        summary.errorMessage = describeError(error);
    };

    onProgress?.(0, total);
    try {
        while (queue.length > 0) {
            const batch = queue.shift()!;
            try {
                const reply = await raceAbort(ask(batch, provider, signal), signal);
                const wanted = new Set(batch.map(model => model.id));
                // Only records we asked about: a row for any other id is not ours to accept.
                const rows = new Map(parseValidationReply(reply.text, reply)
                    .map((row): [string, ValidationRow] => [row.id.trim(), row])
                    .filter(([id]) => wanted.has(id)));
                if (rows.size > 0) {
                    addChanges(summary, await applyRows(rows));
                    failuresInARow = 0;
                }

                const missing = batch.filter(model => !rows.has(model.id));
                done += batch.length - missing.length;
                if (missing.length > 0) {
                    const name = provider.cfg.name || provider.key;
                    if (reply.truncated && batch.length > 1) {
                        // Too long after all. Ask for the rest in smaller pieces; every step gets smaller, so this ends.
                        const half = rows.size > 0 ? missing.length : Math.ceil(missing.length / 2);
                        queue.unshift(...[missing.slice(0, half), missing.slice(half)].filter(part => part.length > 0));
                    } else {
                        done += missing.length;
                        fail(missing.length, new ProviderError(reply.truncated ? 'truncated' : 'bad-reply', { provider: name }));
                        if (rows.size === 0) failuresInARow++;
                    }
                }
            } catch (error) {
                if (signal.aborted) throw error;
                console.error('[Validation] Batch failed:', error);
                done += batch.length;
                fail(batch.length, error);
                failuresInARow++;
                if (error instanceof ProviderError && error.needsUser) failuresInARow = MAX_FAILURES_IN_A_ROW;
            }
            onProgress?.(done, total);

            if (failuresInARow >= MAX_FAILURES_IN_A_ROW) {
                summary.errors += queue.reduce((sum, rest) => sum + rest.length, 0);
                break;
            }
            if (pauseMs > 0 && queue.length > 0) {
                await raceAbort(new Promise<void>(resolve => { setTimeout(resolve, pauseMs); }), signal);
            }
        }
    } catch (error) {
        if (!signal.aborted) throw error;
        summary.cancelled = true;
    }
    return summary;
}
