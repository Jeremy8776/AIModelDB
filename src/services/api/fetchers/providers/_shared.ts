/**
 * Shared helpers for provider model-API fetchers.
 *
 * These sources expose a clean JSON `/models` endpoint (mostly OpenAI-compatible
 * `{ data: [...] }`). They host first-party / curated commercial models accessed
 * via API — no weights, no on-prem. We map each to the canonical Model type and
 * tag them `api`/`commercial` so the merge layer can dedupe the same model across
 * providers by name.
 */

import { Model, LicenseInfo, Domain } from '../../../../types';
import { isDecisionName, isDedicatedVlmName, isMultimodalName } from '../../utils/domain-utils';
import { fetchSourceJson } from '../../utils/source-http';

/** GET JSON from a provider API. Routing, cancel and error messages: see source-http. */
export function fetchProviderJson<T>(
    url: string,
    headers: Record<string, string> = {},
    abortSignal?: AbortSignal
): Promise<T> {
    return fetchSourceJson<T>(url, { headers, signal: abortSignal });
}

/**
 * Hosted commercial models accessed via API: closed weights, attribution
 * required by ToS, not on-prem friendly. Only for a model that is known to be closed.
 * A host of open models (Together, Groq, Bedrock...) uses UNKNOWN_LICENSE: the terms of
 * its API are not the licence of the model.
 */
export const COMMERCIAL_API_LICENSE: LicenseInfo = {
    name: 'Proprietary',
    type: 'Proprietary',
    commercial_use: true,
    attribution_required: true,
    share_alike: false,
    copyleft: false,
    notes: 'Commercial API access; see provider terms.',
};

export const COMMERCIAL_API_HOSTING = {
    weights_available: false,
    api_available: true,
    on_premise_friendly: false,
};

/**
 * Infer a coarse domain from a model id/name. Provider `/models` endpoints
 * rarely declare modality, so we keyword-match. Defaults to 'LLM' because these
 * are overwhelmingly text/chat catalogs — pass a different `fallback` for image/
 * audio-heavy providers.
 */
export function inferDomainFromId(id: string, fallback: Domain = 'LLM'): Domain {
    const s = (id || '').toLowerCase();
    if (/(embed|embedding|rerank|bge|gte|e5\b)/.test(s)) return 'Embedding';
    if (/(whisper|speech-to-text|stt|transcrib|asr)/.test(s)) return 'ASR';
    if (/(tts|text-to-speech|speech-?\d|voice|audio|sonic|playht|elevenlabs)/.test(s)) return 'TTS';
    if (/(dall-?e|image|flux|stable-?diffusion|sdxl|imagen|playground-v|kandinsky|recraft)/.test(s)) return 'ImageGen';
    if (/(video|sora|veo|ltx|mochi|wan-?\d|\bkling)/.test(s)) return 'VideoGen';
    if (isDecisionName(s)) return 'Decision';
    if (isDedicatedVlmName(s)) return 'VLM';
    if (isMultimodalName(s)) return 'Multimodal';
    return fallback;
}

/**
 * Convert a unix-seconds timestamp (OpenAI `created`) to ISO YYYY-MM-DD.
 */
export function unixToIsoDate(created?: number | null): string | null {
    if (created == null || !Number.isFinite(created) || created <= 0) return null;
    // OpenAI `created` is seconds; guard against ms by magnitude.
    const ms = created > 1e12 ? created : created * 1000;
    const d = new Date(ms);
    if (isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
}

/** Build the canonical id used for cross-source dedupe by exact id is avoided —
 * we namespace by source so the *name*-based matcher does the merging. */
export function namespacedId(source: string, modelId: string): string {
    return `${source}:${modelId}`;
}
