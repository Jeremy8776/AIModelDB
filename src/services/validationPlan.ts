/**
 * Splits a validation run into requests, and estimates its size and cost.
 *
 * The model repeats every row in its reply, so the reply sets the batch size: a batch that
 * does not fit the model's output limit comes back cut off. All numbers are estimates.
 */
import type { Model } from "../types";
import { getCatalogModel } from "../constants/apiProviders";
import type { SelectedProvider } from "./api/providers/provider-selection";
import { resolveModel, resolveProtocol } from "./api/providers/request-builder";
import { createDatabaseValidationPrompt, promptCsv } from "./validation";

/** Most records in one request, however short their rows are. */
export const DEFAULT_BATCH_SIZE = 50;

const CHARS_PER_TOKEN = 3; // low on purpose: quotes, commas and ids split into many tokens
const TOKENS_ADDED_PER_ROW = 120; // room for the blanks that get filled
/** Above this, one lost request costs too much, and a long answer drops rows. */
const MAX_REPLY_TOKENS = 8_000;
/** Fits the smallest context the request builder asks Ollama for, with the prompt. */
const OLLAMA_REPLY_TOKENS = 2_500;
const UNKNOWN_MODEL_OUTPUT = 4_096;
/** Thinking counts towards the output limit too, so rows get only part of it. */
const SHARE_FOR_ROWS = 0.6;

const tokens = (chars: number) => Math.ceil(chars / CHARS_PER_TOKEN);

function rowTokens(model: Model): number {
    const csv = promptCsv([model]);
    return tokens(csv.length - csv.indexOf('\n')) + TOKENS_ADDED_PER_ROW;
}

/** Reply tokens one request may ask for. */
export function replyBudget({ key, cfg }: SelectedProvider): number {
    if (resolveProtocol(key, cfg) === 'ollama') return OLLAMA_REPLY_TOKENS;
    const limit = getCatalogModel(key, resolveModel(key, cfg).model)?.maxOutput
        ?? (cfg.isCustom ? UNKNOWN_MODEL_OUTPUT : 2 * UNKNOWN_MODEL_OUTPUT);
    return Math.min(MAX_REPLY_TOKENS, Math.floor(limit * SHARE_FOR_ROWS));
}

export function planBatches(models: Model[], provider: SelectedProvider, maxRecords = DEFAULT_BATCH_SIZE): Model[][] {
    const budget = replyBudget(provider);
    const batches: Model[][] = [];
    let used = Infinity; // opens the first batch
    for (const model of models) {
        const size = rowTokens(model);
        if (used + size > budget || batches[batches.length - 1].length >= Math.max(1, maxRecords)) {
            batches.push([]);
            used = 0;
        }
        batches[batches.length - 1].push(model);
        used += size;
    }
    return batches;
}

export function estimateTokens(batches: Model[][]): { input: number; output: number } {
    const instructions = tokens(createDatabaseValidationPrompt([]).length);
    let rows = 0;
    let count = 0;
    for (const model of batches.flat()) {
        rows += rowTokens(model);
        count++;
    }
    return { input: batches.length * instructions + rows - count * TOKENS_ADDED_PER_ROW, output: rows };
}

/** Cost in USD: 0 for Ollama, null when the price is not known. */
export function estimateCostUsd(
    { input, output }: { input: number; output: number },
    { key, cfg }: SelectedProvider,
    livePrice?: { input: number; output: number } | null
): number | null {
    if (resolveProtocol(key, cfg) === 'ollama') return 0;
    const price = livePrice ?? getCatalogModel(key, resolveModel(key, cfg).model)?.price;
    return price ? (input * price.input + output * price.output) / 1_000_000 : null;
}
