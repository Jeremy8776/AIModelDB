/**
 * ONNX Model Zoo fetcher.
 *
 * Source: the hub manifest in github.com/onnx/models (public, no key).
 * The manifest lists one row per exported file, so a model appears once per
 * opset. We keep one record per model name, taken from its highest opset.
 * All zoo models are Apache-2.0 with downloadable weights.
 */

import { LicenseInfo, Model } from '../../../../types';
import { Fetcher, SyncOptions, SyncCallbacks, SyncResult } from '../../../sync/SyncTypes';
import { isModelComplete } from '../../filtering';
import { fetchProviderJson, namespacedId } from '../providers/_shared';

export const ONNX_MANIFEST_URL = 'https://raw.githubusercontent.com/onnx/models/main/ONNX_HUB_MANIFEST.json';
const SOURCE = 'ONNX Model Zoo';
const SOURCE_KEY = 'onnx-model-zoo';

const APACHE_LICENSE: LicenseInfo = {
    name: 'Apache-2.0',
    url: 'https://github.com/onnx/models/blob/main/LICENSE',
    type: 'OSI',
    commercial_use: true,
    attribution_required: true,
    share_alike: false,
    copyleft: false,
};

export interface OnnxManifestEntry {
    model: string;
    model_path: string;              // "validated/vision/classification/resnet/model/resnet50-v1-12.onnx"
    onnx_version?: string;
    opset_version?: number;
    metadata?: {
        model_bytes?: number;
        tags?: string[];
    };
}

/** Domain from the zoo's folder layout: validated/<modality>/<task>/... */
function onnxDomain(path: string): Model['domain'] {
    const [, modality, task = ''] = path.toLowerCase().split('/');
    if (modality === 'text') return 'LLM';
    if (task.includes('super_resolution')) return 'Upscaler';
    if (modality === 'vision') return 'Vision';
    return 'Other';
}

/**
 * Map one manifest row into the canonical Model record. Pure.
 */
export function mapOnnxEntry(entry: OnnxManifestEntry): Model {
    const parts = entry.model_path.split('/');
    const task = parts[2] || '';
    // The merge layer matches records on url and repo, so both must be unique
    // per model: link the file itself, and leave the shared repo out.
    const url = `https://github.com/onnx/models/blob/main/${entry.model_path}`;
    const tags = ['onnx', ...(entry.metadata?.tags || [])];
    if (task) tags.push(`task:${task.replace(/_/g, '-')}`);

    const analytics: Record<string, number | string> = {};
    if (entry.opset_version != null) analytics.opset_version = entry.opset_version;
    if (entry.metadata?.model_bytes) analytics.model_bytes = entry.metadata.model_bytes;

    return {
        id: namespacedId(SOURCE_KEY, entry.model.toLowerCase().replace(/\s+/g, '-')),
        name: entry.model,
        description: null,
        provider: 'ONNX',
        domain: onnxDomain(entry.model_path),
        source: SOURCE,
        url,
        repo: null,
        license: APACHE_LICENSE,
        pricing: [],
        updated_at: null,
        release_date: null,
        tags: Array.from(new Set(tags)),
        parameters: null,
        context_window: null,
        indemnity: 'None',
        data_provenance: 'Open Source',
        usage_restrictions: [],
        hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
        downloads: null,
        analytics,
    };
}

/** One record per model name, from its highest-opset row. Pure. */
export function mapOnnxManifest(entries: OnnxManifestEntry[]): Model[] {
    const latest = new Map<string, OnnxManifestEntry>();
    for (const entry of entries) {
        if (!entry?.model || !entry.model_path) continue;
        const seen = latest.get(entry.model);
        if (!seen || (entry.opset_version ?? 0) > (seen.opset_version ?? 0)) latest.set(entry.model, entry);
    }
    return Array.from(latest.values()).map(mapOnnxEntry);
}

export const onnxModelZooFetcher: Fetcher = {
    id: SOURCE_KEY,
    name: SOURCE,
    isEnabled: (options: SyncOptions) => options.dataSources?.[SOURCE_KEY] === true,
    async fetch(_options: SyncOptions, callbacks?: SyncCallbacks): Promise<SyncResult> {
        try {
            const data = await fetchProviderJson<OnnxManifestEntry[]>(ONNX_MANIFEST_URL, {}, callbacks?.abortSignal);
            const models = mapOnnxManifest(Array.isArray(data) ? data : []);
            return {
                complete: models.filter(isModelComplete),
                flagged: models.filter(m => !isModelComplete(m)),
            };
        } catch (err: any) {
            if (err?.name === 'AbortError') throw err;
            console.error('[ONNX Model Zoo] Fetch error:', err?.message || err);
            return { complete: [], flagged: [] };
        }
    },
};
