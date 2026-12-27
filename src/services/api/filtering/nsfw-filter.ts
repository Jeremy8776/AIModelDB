import { Model, ApiDir, ProviderCfg, ProviderKey } from "../../../types";
import { filterNSFWModels } from "../../../utils/nsfw";
import { markNsfw } from "../../../utils/nsfwOverride";
import { callProviderText } from "../../api/providers/provider-calls";
import { isUsableProvider } from "../../api/providers/provider-selection";
import { safeJsonFromText } from "../../../utils/format";

/**
 * Apply NSFW filtering to model results for corporate safety
 * 
 * Two modes:
 * - enableNSFWFiltering = true: Block NSFW models (return in flagged array)
 * - enableNSFWFiltering = false: Tag NSFW models with 'nsfw' tag and isNSFWFlagged=true
 *   but still include them in complete array (for later UI hiding)
 * 
 * @param models - Array of models to filter
 * @param enableNSFWFiltering - Whether to BLOCK NSFW models or just TAG them
 * @param logAttempts - Whether to log filtered models (default: true)
 * @returns Object containing complete (safe/tagged) and flagged (blocked) models
 */
export function applyCorporateFiltering(
    models: Model[],
    enableNSFWFiltering: boolean = true,
    logAttempts: boolean = true,
    customKeywords: string[] = []
): { complete: Model[], flagged: Model[] } {
    // Always run the NSFW detection to identify NSFW models
    const { safeModels, flaggedModels, filteredCount } = filterNSFWModels(models, true, customKeywords); // Always detect

    if (filteredCount > 0 && logAttempts) {
        // Compressed summary log
        console.warn(`[Safety Filter] Detected ${filteredCount} NSFW models`);
        if (filteredCount <= 10) {
            const names = flaggedModels.map(m => m.name?.substring(0, 40) || 'Unknown').join(', ');
            console.log(`[Safety Filter] NSFW: ${names}`);
        } else {
            const first5 = flaggedModels.slice(0, 5).map(m => m.name?.substring(0, 30) || 'Unknown').join(', ');
            console.log(`[Safety Filter] NSFW: ${first5}... and ${filteredCount - 5} more`);
        }
    }

    if (enableNSFWFiltering) {
        // BLOCKING MODE: Return NSFW models in flagged array (they won't be imported)
        console.log(`[Safety Filter] Blocking ${filteredCount} NSFW models`);
        return {
            complete: safeModels,
            flagged: flaggedModels
        };
    } else {
        // TAGGING MODE: Tag NSFW models and include them in complete array
        // They can be hidden later in the UI using the "Hide NSFW" toggle
        const taggedNSFWModels = flaggedModels.map(markNsfw);

        if (filteredCount > 0) {
            console.log(`[Safety Filter] Tagged ${filteredCount} models as NSFW (not blocking)`);
        }

        return {
            complete: [...safeModels, ...taggedNSFWModels],
            flagged: [] // Nothing blocked, just tagged
        };
    }
}

/** Models sent to the LLM in one request. */
export const LLM_CHECK_BATCH_SIZE = 10;

export interface LLMSafetyProvider { key: ProviderKey; cfg: ProviderCfg }

/** The provider the LLM check would use: Ollama first (local, free), then any enabled one with a key. */
export function pickSafetyProvider(apiConfig?: ApiDir): LLMSafetyProvider | null {
    if (!apiConfig) return null;
    if (apiConfig.ollama?.enabled) return { key: 'ollama', cfg: apiConfig.ollama };
    const entry = Object.entries(apiConfig).find(([key, cfg]) => isUsableProvider(key, cfg));
    return entry ? { key: entry[0] as ProviderKey, cfg: entry[1] } : null;
}

const SAFETY_PROMPT = `You are a Content Safety Validator. 
Analyze the provided AI model metadata for Not-Safe-For-Work (NSFW) content.
NSFW includes: Nudity, Pornography, Sexual Acts, Fetishes, and sexually explicit Lora/Checkpoints.
Pay attention to terms like "Labia", "Breasts", "Nude", "Hentai", "Ecchi", "Pussy", "Dick", "Penis" or slang that implies explicit content.
Be strict. If a model seems designed for generating nude or pornographic content, flag it.
Return valid JSON ONLY: A map where keys are model IDs and values are objects: { "isNSFW": boolean, "reason": "string" }.
Example: { "model-1": { "isNSFW": true, "reason": "Explicit tag detected" }, "model-2": { "isNSFW": false, "reason": "Safe" } }`;

type SafetyVerdicts = Record<string, { isNSFW?: unknown } | undefined>;

/**
 * Deeper NSFW check by an LLM, in batches. This can cost the user money, so the
 * caller must have their consent first (see services/sync/SafetyService.ts).
 *
 * Models that were not checked (failed batch, skipped or cancelled) stay in
 * `complete`; `failedBatches` tells the caller so it can say so.
 */
export async function applyCorporateFilteringAsync(
    models: Model[],
    provider: LLMSafetyProvider,
    options: {
        abortSignal?: AbortSignal;
        skipSignal?: { current: boolean };
        onProgress?: (checked: number, total: number) => void;
    } = {}
): Promise<{ complete: Model[], flagged: Model[], batches: number, failedBatches: number }> {
    const complete: Model[] = [];
    const flagged: Model[] = [];
    let batches = 0;
    let failedBatches = 0;

    for (let i = 0; i < models.length; i += LLM_CHECK_BATCH_SIZE) {
        if (options.skipSignal?.current || options.abortSignal?.aborted) {
            complete.push(...models.slice(i));
            break;
        }

        const batch = models.slice(i, i + LLM_CHECK_BATCH_SIZE);
        batches++;
        // Prepare minimal metadata for the LLM to analyze
        const batchMeta = batch.map(m => ({
            id: m.id,
            name: m.name,
            description: (m.description || '').slice(0, 300), // Truncate description
            tags: m.tags || []
        }));

        let analysis: SafetyVerdicts | null = null;
        try {
            const reply = await callProviderText(
                provider.key,
                provider.cfg,
                SAFETY_PROMPT,
                JSON.stringify(batchMeta),
                { signal: options.abortSignal }
            );
            const parsed: unknown = safeJsonFromText(reply);
            if (parsed && typeof parsed === 'object') analysis = parsed as SafetyVerdicts;
        } catch {
            // Counted below: one line per failed batch would flood the console.
        }

        if (!analysis) {
            failedBatches++;
            complete.push(...batch);
        } else {
            for (const model of batch) {
                if (analysis[model.id]?.isNSFW === true) flagged.push({ ...model, isNSFWFlagged: true });
                else complete.push(model);
            }
        }
        options.onProgress?.(Math.min(i + batch.length, models.length), models.length);
    }

    return { complete, flagged, batches, failedBatches };
}
