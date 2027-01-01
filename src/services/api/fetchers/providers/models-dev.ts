/**
 * models.dev: an open, MIT-licensed list of model facts (https://github.com/anomalyco/models.dev). No key.
 *
 * Two files are read. models.json has one entry per model. api.json has one block per provider, and most
 * of its entries are a host's copy of a model, so only the block of the maker itself is used: for the
 * maker's price, and for what the maker's own API can do.
 *
 * The merge treats this source as a supplement (utils/mergeLogic.ts): it fills blanks and never replaces
 * a fact from another source. Its price is marked `byMaker`, which makes it the headline price.
 */
import { Model, Pricing } from '../../../../types';
import { Fetcher, SyncCallbacks, SyncOptions, SyncResult } from '../../../sync/SyncTypes';
import { capabilityTag } from '../../../../utils/modelCapabilities';
import { MODELS_DEV } from '../../../../utils/modelsDev';
import { hasNoContext } from '../../../../utils/sourceCleanup';
import { classifyImageInput } from '../../utils/domain-utils';
import { licenseInfoFrom } from '../../utils/license-utils';
import { toSyncResult } from '../../utils/source-result';
import { COMMERCIAL_API_HOSTING, COMMERCIAL_API_LICENSE, fetchProviderJson, inferDomainFromId, namespacedId } from './_shared';

const MODELS_URL = 'https://models.dev/models.json';
const PROVIDERS_URL = 'https://models.dev/api.json';

interface Cost {
    input?: number;
    output?: number;
    cache_read?: number;
    cache_write?: number;
    tiers?: Array<{ input?: number; output?: number; tier?: { type?: string; size?: number } }>;
}

export interface ModelsDevModel {
    id: string; // "anthropic/claude-opus-4-5"
    name?: string;
    description?: string;
    type?: string;
    tool_call?: boolean;
    reasoning?: boolean;
    open_weights?: boolean;
    knowledge?: string;
    release_date?: string;
    modalities?: { input?: string[]; output?: string[] };
    limit?: { context?: number; output?: number };
    license?: string;
    weights?: Array<{ url?: string }>;
}

export interface ModelsDevOffer {
    id: string;
    canonical_model_id?: string;
    structured_output?: boolean;
    status?: string;
    cost?: Cost;
}

export interface ModelsDevProvider {
    name?: string;
    models?: Record<string, ModelsDevOffer>;
}

/**
 * Makers whose own API has another id than their models have. Z.ai is the dollar price list of Zhipu AI:
 * the other block holds converted yuan prices.
 */
const MAKERS: Record<string, { block: string; name: string }> = {
    'bytedance-seed': { block: 'byteplus', name: 'ByteDance' }, tencent: { block: 'tencent-tokenhub', name: 'Tencent' },
    amazon: { block: 'amazon-bedrock', name: 'Amazon' }, 'arcee-ai': { block: 'arcee', name: 'Arcee AI' },
    huawei: { block: 'huawei-maas', name: 'Huawei' }, abacusai: { block: 'abacus', name: 'Abacus.AI' },
    subquadratic: { block: 'subq', name: 'Subquadratic' }, fireworks: { block: 'fireworks-ai', name: 'Fireworks AI' },
    zhipuai: { block: 'zai', name: 'Z.ai' },
};

const DOMAIN_BY_TYPE: Record<string, Model['domain']> = {
    image: 'ImageGen', video: 'VideoGen', speech: 'TTS', transcription: 'ASR', embedding: 'Embedding', reranking: 'Embedding',
};

function domainOf(raw: ModelsDevModel): Model['domain'] {
    if (raw.type && DOMAIN_BY_TYPE[raw.type]) return DOMAIN_BY_TYPE[raw.type];
    const takes = raw.modalities?.input ?? [];
    const gives = raw.modalities?.output ?? [];
    // Music generators also return their lyrics. Voice chat models can call tools, or are marked realtime.
    if (gives.includes('audio') && raw.type !== 'realtime' && !raw.tool_call) return 'Audio';
    if (!gives.includes('text')) {
        if (gives.includes('video')) return 'VideoGen';
        if (gives.includes('image')) return 'ImageGen';
        if (gives.includes('audio')) return 'Audio';
    }
    if (takes.length === 1 && takes[0] === 'audio') return 'ASR';
    const audioOrVideo = takes.includes('audio') || takes.includes('video');
    if (takes.includes('image')) return classifyImageInput(raw.id, audioOrVideo);
    return audioOrVideo ? 'Multimodal' : inferDomainFromId(raw.id, 'LLM');
}

/** The maker's price per 1M tokens. A price of zero means "not sold by token" here, never "free". */
function makerPrice(name: string, cost: Cost | undefined): Pricing[] {
    if (!cost || !(Number(cost.input) > 0 || Number(cost.output) > 0)) return [];
    const long = cost.tiers?.find(entry => entry.tier?.type === 'context' && entry.tier.size);
    return [{
        model: name, unit: '1M tokens', currency: 'USD', input: cost.input ?? null, output: cost.output ?? null,
        ...(cost.cache_read ? { cacheRead: cost.cache_read } : {}),
        ...(cost.cache_write ? { cacheWrite: cost.cache_write } : {}),
        ...(long ? { notes: `Above ${Math.round(long.tier!.size! / 1000)}K tokens: $${long.input} input, $${long.output} output` } : {}),
        url: 'https://models.dev/', source: MODELS_DEV, byMaker: true,
    }];
}

const isoDay = (value?: string): string | null => (/^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? value! : null);

/** Most training dates name only a month. */
const isoDayOrMonth = (value?: string): string | null => (/^\d{4}-(0[1-9]|1[0-2])$/.test(value ?? '') ? value! : isoDay(value));

const repoOf = (raw: ModelsDevModel): string | null =>
    raw.weights?.find(weights => /^https:\/\/huggingface\.co\//.test(weights.url ?? ''))?.url ?? null;

const byIdLength = (a: { id: string }, b: { id: string }) => a.id.length - b.id.length;

/** Pure: unit-tested without the network. */
export function mapModelsDevModel(raw: ModelsDevModel, maker: string, offer?: ModelsDevOffer): Model {
    const name = (raw.name || raw.id).replace(/\s*\(latest\)$/i, '');
    const open = raw.open_weights === true;
    const repo = repoOf(raw);
    const domain = domainOf(raw);
    const tags = [
        ...(offer ? ['api'] : []),
        ...(raw.tool_call ? [capabilityTag('tools')] : []),
        ...(raw.reasoning ? [capabilityTag('reasoning')] : []),
        ...(offer?.structured_output ? [capabilityTag('structured')] : []),
        // The maker stops serving it. Open weights stay usable, so there it would mislead.
        ...(offer?.status === 'deprecated' && !open ? ['deprecated'] : []),
    ];
    return {
        id: namespacedId(MODELS_DEV, raw.id),
        name,
        description: raw.description ?? null,
        provider: maker,
        domain,
        source: MODELS_DEV,
        url: `https://models.dev/models/${raw.id}`,
        repo,
        license: open ? licenseInfoFrom(raw.license) : COMMERCIAL_API_LICENSE,
        pricing: makerPrice(name, offer?.cost),
        updated_at: null,
        release_date: isoDay(raw.release_date),
        tags,
        parameters: null,
        context_window: !hasNoContext(domain) && raw.limit?.context ? String(raw.limit.context) : null,
        max_output: raw.limit?.output || null,
        knowledge_cutoff: isoDayOrMonth(raw.knowledge),
        indemnity: 'Unknown',
        data_provenance: open ? null : 'Commercial',
        usage_restrictions: [],
        hosting: { ...COMMERCIAL_API_HOSTING, api_available: !!offer, weights_available: open, on_premise_friendly: open },
        downloads: null,
        analytics: {},
    };
}

export function mapModelsDev(models: Record<string, ModelsDevModel>, providers: Record<string, ModelsDevProvider>): Model[] {
    const taken = new Set<string>();
    // Shortest id first: a "highspeed" edition names the repository of the plain model, which has it by right.
    return Object.values(models).filter(raw => raw?.id?.includes('/')).sort(byIdLength).map(raw => {
        const vendor = raw.id.split('/')[0];
        const block = MAKERS[vendor]?.block ?? vendor;
        // Bedrock lists a model again for each region, with a prefix on the id and a higher price.
        const offer = Object.values(providers[block]?.models ?? {})
            .filter(entry => (entry.canonical_model_id ?? `${block}/${entry.id}`) === raw.id).sort(byIdLength)[0];
        const maker = MAKERS[vendor]?.name ?? providers[vendor]?.name?.replace(/\s*\(.*\)$/, '') ?? vendor;
        const model = mapModelsDevModel(raw, maker, offer);
        if (!model.repo) return model;
        if (taken.has(model.repo.toLowerCase())) return { ...model, repo: null };
        taken.add(model.repo.toLowerCase());
        return model;
    });
}

export async function fetchModelsDev(abortSignal?: AbortSignal): Promise<SyncResult> {
    const [models, providers] = await Promise.all([
        fetchProviderJson<Record<string, ModelsDevModel>>(MODELS_URL, {}, abortSignal),
        fetchProviderJson<Record<string, ModelsDevProvider>>(PROVIDERS_URL, {}, abortSignal),
    ]);
    const mapped = mapModelsDev(models ?? {}, providers ?? {});
    if (mapped.length === 0) throw new Error(`${MODELS_DEV} sent its list in another format.`);
    return toSyncResult(mapped);
}

export const modelsDevFetcher: Fetcher = {
    id: 'modelsdev',
    name: MODELS_DEV,
    isEnabled: (options: SyncOptions) => options.dataSources?.modelsdev === true,
    fetch: (_options: SyncOptions, callbacks?: SyncCallbacks): Promise<SyncResult> => fetchModelsDev(callbacks?.abortSignal),
};
