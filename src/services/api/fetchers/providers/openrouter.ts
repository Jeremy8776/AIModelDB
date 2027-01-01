/**
 * OpenRouter fetcher.
 *
 * Source: https://openrouter.ai/api/v1/models, public, no API key required.
 * Without `output_modalities=all` it lists text models only.
 * Returns `{ data: [...] }` with pricing, context length and an `architecture`
 * block that names the input and output types.
 */

import { Model } from '../../../../types';
import { Fetcher, SyncOptions, SyncCallbacks, SyncResult } from '../../../sync/SyncTypes';
import { requireList, toSyncResult } from '../../utils/source-result';
import { classifyImageInput } from '../../utils/domain-utils';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { baseOfVariantId, withoutVariantLabel } from '../../../../utils/openRouterVariants';
import { capabilityTag, type ModelCapability } from '../../../../utils/modelCapabilities';
import { hasNoContext, isOpenRouterAlias } from '../../../../utils/sourceCleanup';
import {
    fetchProviderJson,
    inferDomainFromId,
    unixToIsoDate,
    namespacedId,
    COMMERCIAL_API_LICENSE,
    COMMERCIAL_API_HOSTING,
} from './_shared';
import { openRouterPricing, type OpenRouterPrices } from './openrouter-pricing';

export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models?output_modalities=all';
const SOURCE = 'OpenRouter';

interface RawOpenRouterModel {
    id: string;                       // e.g. "anthropic/claude-3.5-sonnet"
    canonical_slug?: string;
    hugging_face_id?: string | null;  // e.g. "zai-org/GLM-5.3", for models with open weights
    is_open_weight?: boolean;
    name?: string;                    // e.g. "Anthropic: Claude 3.5 Sonnet"
    created?: number;                 // unix seconds
    description?: string;
    context_length?: number | null;
    architecture?: {
        modality?: string;            // e.g. "text->text", "text+image->text"
        input_modalities?: string[];
        output_modalities?: string[];
        tokenizer?: string;
    };
    pricing?: OpenRouterPrices;
    top_provider?: {
        context_length?: number | null;
        max_completion_tokens?: number | null;
        is_moderated?: boolean;
    };
    per_request_limits?: unknown;
    supported_parameters?: string[];  // e.g. ["tools", "reasoning", "temperature"]
    knowledge_cutoff?: string | null; // e.g. "2026-01-31"
    expiration_date?: string | null;  // the day OpenRouter switches the model off
}

const CAPABILITY_BY_PARAMETER = new Map<string, ModelCapability>([['tools', 'tools'], ['reasoning', 'reasoning'], ['structured_outputs', 'structured']]);

/** A date without its time. Anything that is not a date is left out. */
const isoDay = (value: unknown): string | null => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0]) || null;

/** OpenRouter ids are "vendor/model". The vendor is the real model provider. */
function providerFromId(id: string, name?: string): string | null {
    if (name && name.includes(':')) return name.split(':')[0].trim();
    if (id.includes('/')) return id.split('/')[0].trim();
    return null;
}

/** What the model makes decides the domain. The input only matters for models that answer in text. */
const DOMAIN_BY_OUTPUT: Record<string, Model['domain']> = {
    video: 'VideoGen',
    image: 'ImageGen',
    speech: 'TTS',
    transcription: 'ASR',
    decisions: 'Decision',
    embeddings: 'Embedding',
    rerank: 'Embedding',
};

function domainFromArchitecture(raw: RawOpenRouterModel): Model['domain'] {
    const out = raw.architecture?.output_modalities || [];
    const inp = raw.architecture?.input_modalities || [];
    const modality = (raw.architecture?.modality || '').toLowerCase();

    // The "auto" routers list every output of the models behind them.
    if (raw.architecture?.tokenizer === 'Router' && out.length > 1) return 'Multimodal';
    const made = out.find(o => o in DOMAIN_BY_OUTPUT);
    if (made) return DOMAIN_BY_OUTPUT[made];
    if (modality.includes('->image')) return 'ImageGen';
    // A price per piece marks a music generator. Voice chat models are billed by token.
    if (out.includes('audio') && Number(raw.pricing?.request) > 0) return 'Audio';
    const takesAudioOrVideo = inp.includes('audio') || inp.includes('video');
    if (inp.includes('image') || modality.includes('image')) return classifyImageInput(raw.id, takesAudioOrVideo);
    // Text plus audio or video in, text out, is still a general multimodal model.
    if (takesAudioOrVideo && inp.includes('text') && out.includes('text')) return 'Multimodal';
    if (inp.includes('audio') || out.includes('audio')) return 'Audio';
    // Fall back to id-based inference, defaulting to LLM.
    return inferDomainFromId(raw.id, 'LLM');
}

/**
 * Map a raw OpenRouter model to the canonical Model record.
 * Pure — unit-tested in isolation.
 */
export function mapOpenRouterModel(raw: RawOpenRouterModel): Model {
    const provider = providerFromId(raw.id, raw.name);
    const openWeights = raw.is_open_weight ?? !!raw.hugging_face_id;

    const url = `https://openrouter.ai/${raw.id}`;
    const pricing = openRouterPricing(raw.name || raw.id, url, raw.pricing, raw.architecture?.output_modalities || ['text']);
    // 0 stands for "does not apply" (speech, image and video models).
    const domain = domainFromArchitecture(raw);
    const ctx = hasNoContext(domain) ? null : raw.context_length || raw.top_provider?.context_length || null;

    const tags = ['api', ...(openWeights ? [] : ['commercial']), 'openrouter'];
    if (raw.architecture?.tokenizer) tags.push(`tokenizer:${raw.architecture.tokenizer}`);
    if (raw.architecture?.modality) tags.push(`modality:${raw.architecture.modality}`);
    for (const parameter of raw.supported_parameters ?? []) {
        const capability = CAPABILITY_BY_PARAMETER.get(parameter);
        if (capability) tags.push(capabilityTag(capability));
    }

    return {
        id: namespacedId('openrouter', raw.id),
        name: raw.name || raw.id,
        description: raw.description ?? null,
        provider: provider,
        domain,
        source: SOURCE,
        url,
        // The same repository Hugging Face reports, so the merge joins the two records exactly.
        repo: raw.hugging_face_id ? `https://huggingface.co/${raw.hugging_face_id}` : null,
        // The terms of an open model are on its repository. HubLookupService reads them there.
        license: openWeights ? UNKNOWN_LICENSE : COMMERCIAL_API_LICENSE,
        pricing,
        updated_at: null,
        release_date: unixToIsoDate(raw.created),
        tags,
        parameters: null,
        context_window: ctx != null ? String(ctx) : null,
        max_output: raw.top_provider?.max_completion_tokens || null,
        knowledge_cutoff: isoDay(raw.knowledge_cutoff),
        // Sent without a date too: that clears a date which OpenRouter has withdrawn.
        retirements: [{ host: SOURCE, date: isoDay(raw.expiration_date), url }],
        indemnity: 'Unknown',
        data_provenance: openWeights ? null : 'Commercial',
        usage_restrictions: [],
        hosting: { ...COMMERCIAL_API_HOSTING, weights_available: openWeights, on_premise_friendly: openWeights },
        downloads: null,
        analytics: {},
    };
}

/**
 * One record per model: the prices of its free, batch and TEE variants go behind its own.
 * A variant listed without its model keeps its id, so a deleted one stays deleted.
 */
export function foldVariants(models: Model[]): Model[] {
    const groups = new Map<string, Model[]>();
    for (const model of models) {
        const variantOf = baseOfVariantId(model.id);
        const group = groups.get(variantOf ?? model.id) ?? [];
        if (variantOf) group.push(model);
        else group.unshift(model);
        groups.set(variantOf ?? model.id, group);
    }
    return Array.from(groups.values(), group => ({
        ...group[0],
        name: baseOfVariantId(group[0].id) ? withoutVariantLabel(group[0].name) : group[0].name,
        pricing: group.flatMap(model => model.pricing ?? []),
    }));
}

export async function fetchOpenRouterModels(abortSignal?: AbortSignal): Promise<SyncResult> {
    const data = await fetchProviderJson<{ data?: unknown }>(OPENROUTER_MODELS_URL, {}, abortSignal);
    // "~anthropic/claude-opus-latest" points at a model that is in the list under its own id.
    const rows = requireList<RawOpenRouterModel>(data?.data, SOURCE).filter(row => !isOpenRouterAlias(row.id));
    return toSyncResult(foldVariants(rows.map(mapOpenRouterModel)));
}

export const openRouterFetcher: Fetcher = {
    id: 'openrouter',
    name: 'OpenRouter',
    isEnabled: (options: SyncOptions) => options.dataSources?.openrouter === true,
    fetch: (_options: SyncOptions, callbacks?: SyncCallbacks): Promise<SyncResult> =>
        fetchOpenRouterModels(callbacks?.abortSignal),
};
