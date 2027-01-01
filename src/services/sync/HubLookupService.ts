/**
 * Looks up open models on Hugging Face that no source gave a licence for.
 *
 * API hosts name the repository of an open model but not its licence, and the main Hugging Face
 * pull holds only the most downloaded models. One small request per model fills the gap.
 *
 * Invariants:
 *  - Only an unnamed licence and an empty size are filled. Nothing known is replaced.
 *  - A stored model that already has a licence name is not asked about again.
 *  - The limit never stops at the same models: those not asked about yet go first, then the ones asked longest ago.
 *  - It is extra: a failed request leaves the model as it was and is not a source error.
 */
import type { Model } from '../../types';
import { mapHuggingFaceModel, type RawHuggingFaceModel } from '../api/fetchers/huggingface';
import { hasLicenseName } from '../api/utils/license-utils';
import { fetchSourceJson } from '../api/utils/source-http';
import { isApiLicense } from '../../utils/mergeLogic';
import { createModelMatcher } from './modelMatcher';
import type { SyncCallbacks, SyncOptions } from './SyncTypes';

// shortcut: a fixed limit per sync, far under the hub's 500 requests per 5 minutes. Later syncs do the rest.
const MAX_LOOKUPS = 120;
const AT_ONCE = 8;
const FIELDS = ['cardData', 'pipeline_tag', 'safetensors', 'tags'];

/** When each repository was last asked about, also when it gave nothing. "Delete database" clears it with the other keys. */
const ASKED_KEY = 'aiModelDB_hubLookups';
const MAX_ASKED = 5_000;

type Asked = Record<string, number>;

function readAsked(): Asked {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(ASKED_KEY) ?? '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Asked : {};
    } catch {
        return {};
    }
}

function saveAsked(asked: Asked) {
    const newest = Object.entries(asked).sort((a, b) => b[1] - a[1]).slice(0, MAX_ASKED);
    try { localStorage.setItem(ASKED_KEY, JSON.stringify(Object.fromEntries(newest))); } catch { /* the next sync asks them again */ }
}

const hasNoLicense = (model: Model): boolean => !hasLicenseName(model.license) || isApiLicense(model.license);

/** "org/name" of the model's Hugging Face repository. */
export const hubIdOf = (model: Model): string | null =>
    model.repo?.match(/^https:\/\/huggingface\.co\/([\w.-]+\/[\w.-]+)\/?$/)?.[1] ?? null;

/** The models to ask about. Those that came from Hugging Face itself were answered already. */
export function modelsToLookUp(models: Model[], known: Model[], asked: Asked = {}): Model[] {
    const askedAt = (model: Model) => asked[hubIdOf(model)!] ?? 0;
    const stored = createModelMatcher(known, { matchByName: false });
    return models.filter(model => hubIdOf(model) && hasNoLicense(model) && !/huggingface/i.test(model.source)
        && !model.editedFields?.includes('license') && hasNoLicense(stored(model) ?? model))
        .sort((a, b) => askedAt(a) - askedAt(b)).slice(0, MAX_LOOKUPS);
}

/** The models that got a licence or a size, changed. */
export async function runHubLookup(models: Model[], options: SyncOptions, callbacks: SyncCallbacks = {}): Promise<Model[]> {
    if (options.dataSources?.huggingface !== true) return [];
    const signal = callbacks.abortSignal;
    const asked = readAsked();
    const now = Date.now();
    const wanted = modelsToLookUp(models, options.knownModels ?? [], asked);
    const changed: Model[] = [];
    for (let i = 0; i < wanted.length && !signal?.aborted; i += AT_ONCE) {
        await Promise.all(wanted.slice(i, i + AT_ONCE).map(async model => {
            const fields = FIELDS.map(field => `expand[]=${field}`).join('&');
            try {
                const row = await fetchSourceJson<RawHuggingFaceModel>(`https://huggingface.co/api/models/${hubIdOf(model)}?${fields}`, { signal });
                const found = mapHuggingFaceModel({ ...row, id: hubIdOf(model)! });
                const license = hasLicenseName(found.license) ? found.license : model.license;
                const parameters = model.parameters || found.parameters;
                if (license !== model.license || parameters !== model.parameters) changed.push({ ...model, license, parameters });
            } catch { /* private, renamed or not reachable: the licence stays unknown */ }
            if (!signal?.aborted) asked[hubIdOf(model)!] = now;
        }));
    }
    if (wanted.length > 0) saveAsked(asked);
    if (wanted.length > 0) callbacks.onLog?.(`[HuggingFace] Looked up ${wanted.length} open models, ${changed.length} got a licence or a size`);
    return changed;
}
