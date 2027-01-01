/**
 * Clears wrong facts that older versions stored, because a later sync never clears a value.
 *
 * Used by storedModelRepair.ts, on every load, under the same rules: only a value that is
 * certainly wrong changes, a field the user edited is never touched, a second run changes
 * nothing, and a record that needs nothing comes back as the same object.
 * The fetchers use the same predicates (sourceCleanup.ts), so nothing flips back at a sync.
 */
import { ollamaMaker } from '../services/api/fetchers/registries/ollama-family';
import { domainFromTask, isVisionOnly } from '../services/api/utils/domain-utils';
import { UNKNOWN_LICENSE } from '../services/api/utils/license-utils';
import { modelSize } from '../services/api/utils/parameter-utils';
import type { Model } from '../types';
import { AGENT_SOURCE, realSources } from './agentSource';
import { isApiLicense } from './mergeLogic';
import { hasNoContext, isHubStartDate, isKaggleUpload, isOldCivitasBayRow, isOldGitHubRow, isOpenRouterAlias, ollamaLibraryName } from './sourceCleanup';

/** These hosts sell open models next to closed ones, and every one was stored as "Proprietary". */
const MIXED_HOSTS = new Set([
    'Mistral AI', 'Cohere', 'AWS Bedrock', 'Groq', 'Cerebras', 'Together AI', 'Fireworks AI', 'DeepInfra', 'NVIDIA NIM',
]);
/** Libraries of vision models. Their image classifiers were stored as vision-language models. */
const VISION_LIBRARIES = new Set(['Kaggle', 'ONNX Model Zoo', 'PyTorch Hub', 'TensorFlow Hub']);
const REMOVED_SOURCE = 'CivitasBay';
const REMOVED_HOST = /^https?:\/\/([\w-]+\.)*civitasbay\.org\//i;

/**
 * The size the old code read: the first whole number before a "b" or an "m", so 6B for
 * "Qwen3-0.6B". Kept only to recognise those values.
 */
function oldSize(name: string, tags: string[]): string | null {
    for (const text of [name, ...tags]) {
        const match = text.toLowerCase().match(/\b(\d{1,3})\s*(b|m)\b/);
        if (match) return match[1] + match[2].toUpperCase();
    }
    return null;
}

/** What to change, for a record without hand-edited fields. */
function wrongFacts(model: Model): Partial<Model> {
    const sources = realSources(model.source);
    const tags = (model.tags ?? []).map(String);
    const fix: Partial<Model> = {};
    // An agent may have set the domain on purpose, with evidence, so then only "nobody knew it" is certainly wrong.
    const byAgent = (model.source || '').includes(AGENT_SOURCE);

    if (sources.includes('HuggingFace')) {
        const hubName = model.repo?.replace(/^https?:\/\/huggingface\.co\//i, '') || model.id;
        if (model.parameters && model.parameters === oldSize(hubName, tags)) fix.parameters = modelSize(hubName, tags);
        if (isHubStartDate(model.release_date)) fix.release_date = null;
        // Another source may know better, so a joined record only changes when nobody did.
        if (model.domain === 'Other' || (!byAgent && (sources.length === 1 || model.domain === 'FineTune'))) {
            const task = tags.find(tag => tag.startsWith('task:'))?.slice('task:'.length);
            const domain = domainFromTask(task, hubName, tags);
            if (domain) fix.domain = domain;
        }
    } else if (!byAgent && model.domain === 'VLM' && sources.length > 0 && sources.every(source => VISION_LIBRARIES.has(source)) && isVisionOnly(model.name, tags)) {
        fix.domain = 'Classifier';
    }

    if (isApiLicense(model.license)
        && (model.hosting?.weights_available || (sources.length > 0 && sources.every(source => MIXED_HOSTS.has(source))))) {
        fix.license = UNKNOWN_LICENSE;
    }

    if (model.context_window && hasNoContext(fix.domain ?? model.domain)) fix.context_window = null;

    const ollamaName = ollamaLibraryName(model);
    if (ollamaName && (model.provider === 'Ollama Library' || model.provider === 'Unknown')) fix.provider = ollamaMaker(ollamaName);

    if (sources.includes(REMOVED_SOURCE) && sources.length > 1) {
        fix.source = (model.source || '').split(',').map(s => s.trim()).filter(s => s !== REMOVED_SOURCE).join(', ');
        if (REMOVED_HOST.test(model.url || '')) fix.url = null;
        if (model.links?.some(link => REMOVED_HOST.test(link.url))) fix.links = model.links.filter(link => !REMOVED_HOST.test(link.url));
    }
    return fix;
}

export function repairStoredFacts(model: Model): Model {
    const edited = new Set<string>(model.editedFields ?? []);
    const fixes = Object.entries(wrongFacts(model))
        .filter(([field, value]) => !edited.has(field) && value !== model[field as keyof Model]);
    return fixes.length > 0 ? { ...model, ...Object.fromEntries(fixes) } : model;
}

/** The user marked, edited or filled in this record, so it stays whatever it is. */
const isKept = (model: Model): boolean =>
    !!model.isFavorite || !!model.editedFields?.length || (model.source || '').includes(AGENT_SOURCE);

/**
 * A row that is not a model of its own, and that the sources no longer send: an OpenRouter
 * alias, a personal upload on Kaggle, a record only CivitasBay had, or a repository from the old
 * GitHub source, which listed tools such as PyTorch and not models. A record that the user imported
 * can name the same sources, so those two also need the id that the old source wrote.
 */
export function isLeftoverRow(model: Model): boolean {
    if (isKept(model)) return false;
    const sources = realSources(model.source);
    if (sources.length !== 1) return false;
    return (sources[0] === REMOVED_SOURCE && isOldCivitasBayRow(model))
        || (sources[0] === 'GitHub' && isOldGitHubRow(model))
        || (sources[0] === 'OpenRouter' && isOpenRouterAlias(model.id))
        || (sources[0] === 'Kaggle' && isKaggleUpload(model));
}
