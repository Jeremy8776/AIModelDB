/**
 * Decides whether an incoming model is one the list already holds.
 *
 * `matchExistingIndex` is the rule book, written as a plain scan.
 * `ModelMatchIndex` gives the same answers from hash lookups for large merges.
 * The two must always agree: see mergeLogic.index.test.ts.
 *
 * Order of the rules, first hit wins:
 *  1. the same id;
 *  2. an id that was merged into the stored record earlier (see recordIds.ts), or
 *     an OpenRouter variant of the same model (see openRouterVariants.ts);
 *  3. the same repo, then the same url, unless the stored record already
 *     stands for another record of the same source. Sources reuse one docs page
 *     or one repository for many models, so an equal link is then no proof;
 *  4. the same normalised name, only when auto-merge is on, and never when the
 *     two records name different Hugging Face repositories. For equal vendors the
 *     other names a record goes by count too (see otherNames).
 */
import { Domain, Model, isLanguageDomain } from '../types';
import { realSources } from './agentSource';
import { normalizeNameForMatch } from './format';
import { baseOfVariantId } from './openRouterVariants';
import { isAnotherRecordOfSameSource, knownIds } from './recordIds';
import { normalizeRepoUrl } from './sourceHelpers';

/**
 * Can two records with these domains be the same model? Exact match, or both
 * in the LLM / VLM / Multimodal family (sources disagree on that label).
 */
export const domainsCompatible = (a?: Domain | null, b?: Domain | null): boolean => {
    if (!a || !b || a === b) return true;
    return isLanguageDomain(a) && isLanguageDomain(b);
};

// Sources where anyone can upload a model under any name.
const USER_UPLOAD_SOURCES = new Set(['huggingface', 'civitai', 'civitasbay', 'github', 'kaggle', 'replicate']);
const fromUserUploadHub = (m: Model): boolean =>
    (m.source || '').toLowerCase().split(',').some(s => USER_UPLOAD_SOURCES.has(s.trim()));

// Hub organisation names for vendors whose API name differs.
// shortcut: a short hand-kept table; unknown vendors must match exactly, which
// errs towards two rows, never towards a wrong merge.
const VENDOR_ALIASES: Record<string, string> = {
    metallama: 'meta', facebook: 'meta', mistralai: 'mistral', deepseekai: 'deepseek',
    googledeepmind: 'google', qwen: 'alibaba', alibabanlp: 'alibaba', stabilityai: 'stability',
    metamodels: 'meta', zaiorg: 'zai', minimaxai: 'minimax', xiaomimimo: 'xiaomi', stepfunai: 'stepfun',
    perplexityai: 'perplexity', coherelabs: 'cohere', cohereforai: 'cohere', ibmgranite: 'ibm',
    spacexai: 'xai', spacexsi: 'xai', xaiorg: 'xai', instituteoffoundationmodels: 'ifm', lgairesearch: 'lgaiexaone',
    koreatelecom: 'kt', rekaai: 'reka', moonshotai: 'moonshot', kimi: 'moonshot', alleninstituteforai: 'allenai',
    antdigitalai: 'antdigital', baselabs: 'baseten', amazonfmr: 'amazon', bytedanceseed: 'bytedance',
    tiiuae: 'tii', huggingfacetb: 'huggingface', thinkingmachineslab: 'thinkingmachines',
};

export const canonicalVendor = (provider?: string | null): string => {
    const key = (provider || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return VENDOR_ALIASES[key] ?? key;
};

/**
 * Provider check for a name match.
 * When either record comes from a user-upload hub the vendors must be the
 * same, so an upload named after a commercial model cannot merge into it and
 * change its licence or hosting flags. Between curated sources the looser rule
 * applies: hosts report the same model under their own provider label.
 */
export const providersAllowNameMerge = (inc: Model, existing: Model, nameLength: number): boolean => {
    if (fromUserUploadHub(inc) || fromUserUploadHub(existing)) {
        const a = canonicalVendor(inc.provider);
        return !!a && a === canonicalVendor(existing.provider);
    }
    const incProv = (inc.provider || '').toString().toLowerCase();
    const exProv = (existing.provider || '').toString().toLowerCase();
    if (incProv === exProv || !incProv || !exProv || incProv.includes(exProv) || exProv.includes(incProv)) return true;
    // A long, specific name (e.g. "llama-3-70b-instruct") is enough on its own.
    return nameLength > 8;
};

/** Repo as a lookup key. Hugging Face ids ignore case, and sources do not agree on it. */
const repoKey = (repo?: string | null): string =>
    /^https?:\/\/huggingface\.co\//i.test(repo || '') ? normalizeRepoUrl(repo) : repo || '';

/** Two different Hugging Face repositories are two models, however alike the names are. */
const reposDisagree = (a: Model, b: Model): boolean => {
    const [first, second] = [repoKey(a.repo), repoKey(b.repo)];
    return first !== second && first.startsWith('huggingface.co/') && second.startsWith('huggingface.co/');
};

// Shorter names ("r1") are too generic to join two records on.
const MIN_NAME_LENGTH = 3;

/**
 * Other normalised names a record goes by: the ones inside the ids merged into it
 * ("openrouter:meta/muse-glimmer-1.5" on a row named "Muse-Glimmer-1.5-30B"), and its
 * own name without the vendor in front ("Amazon Ergo" is "Ergo" elsewhere).
 */
const otherNames = (model: Model): string[] => {
    const name = normalizeNameForMatch(model.name);
    const vendor = (model.provider || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return [
        ...knownIds(model).filter(id => id.includes('/')).map(normalizeNameForMatch),
        ...(vendor && name.startsWith(vendor) ? [name.slice(vendor.length)] : []),
    ].filter(other => other.length >= MIN_NAME_LENGTH);
};

const allNames = (model: Model): string[] =>
    Array.from(new Set([normalizeNameForMatch(model.name), ...otherNames(model)])).filter(name => name.length >= MIN_NAME_LENGTH);

/** Rule 4. `names` is allNames(inc), passed in so that a scan works it out once. */
const sameByName = (inc: Model, names: string[], existing: Model): boolean => {
    // Same domain family (don't merge ImageGen 'Llama' with LLM 'Llama').
    if (!domainsCompatible(inc.domain, existing.domain) || reposDisagree(inc, existing)) return false;
    const name = normalizeNameForMatch(inc.name);
    if (names.includes(name) && name === normalizeNameForMatch(existing.name)
        && providersAllowNameMerge(inc, existing, name.length)) return true;
    const vendor = canonicalVendor(inc.provider);
    return !!vendor && vendor === canonicalVendor(existing.provider)
        && allNames(existing).some(other => names.includes(other));
};

/** The ids rule 2 compares. A variant answers to the id of its model too. */
const matchIds = (model: Model): string[] =>
    knownIds(model).flatMap(id => [id, baseOfVariantId(id)].filter((known): known is string => known !== null));

const modelSources = (model: Model): string[] => realSources(model.source).map(s => s.toLowerCase());

/** May an equal repo or url join these two records? */
const linkIsIdentity = (existing: Model, incoming: Model): boolean =>
    !isAnotherRecordOfSameSource(existing, incoming, modelSources);

export const matchExistingIndex = (arr: Model[], inc: Model, autoMergeDuplicates: boolean): number => {
    // 1) Match by exact id
    let idx = arr.findIndex(e => e.id && inc.id && e.id === inc.id);
    if (idx !== -1) return idx;
    // 2) Match by an id merged earlier
    const incomingIds = new Set(matchIds(inc));
    if (incomingIds.size > 0) {
        idx = arr.findIndex(e => matchIds(e).some(id => incomingIds.has(id)));
        if (idx !== -1) return idx;
    }
    // 3) Match by repo, then by url
    if (inc.repo) {
        idx = arr.findIndex(e => e.repo && repoKey(e.repo) === repoKey(inc.repo) && linkIsIdentity(e, inc));
        if (idx !== -1) return idx;
    }
    if (inc.url) {
        idx = arr.findIndex(e => e.url && e.url === inc.url && linkIsIdentity(e, inc));
        if (idx !== -1) return idx;
    }
    // 4) Optional fuzzy name matching
    if (autoMergeDuplicates) {
        const names = allNames(inc);
        if (names.length > 0) return arr.findIndex(e => sameByName(inc, names, e));
    }
    return -1;
};

/** Ascending positions of the records that share a key. */
type Buckets = Map<string, number[]>;

/** Adds a position to a bucket and keeps it sorted. Most calls append at the end. */
export function addToBucket(buckets: Buckets, key: string | null | undefined, index: number): void {
    if (!key) return;
    const bucket = buckets.get(key);
    if (!bucket) {
        buckets.set(key, [index]);
        return;
    }
    if (index > bucket[bucket.length - 1]) {
        bucket.push(index);
        return;
    }
    if (bucket.includes(index)) return;
    bucket.splice(bucket.findIndex(i => i > index), 0, index);
}

/** Smallest index wins: mirrors `findIndex` returning the first match in array order. */
export function setFirst(map: Map<string, number>, key: string | null | undefined, index: number): void {
    if (!key) return;
    const current = map.get(key);
    if (current === undefined || index < current) map.set(key, index);
}

/**
 * Lookup tables that make `matchExistingIndex` O(1) per incoming record.
 *
 * `matchExistingIndex` scans the whole array up to five times per record, and its
 * fuzzy name pass re-normalises every existing name each time, so merging M records
 * into N costs O(N*M). With tens of thousands of models that froze the UI for
 * seconds per sync. This index returns exactly what `matchExistingIndex` would
 * (first match in array order, same predicates) from hash lookups.
 *
 * Invariants: indices are only ever appended or filled in (mergeRecords never
 * clears a url/repo/merged id and never changes id, name or provider), so the
 * maps stay valid as the batch mutates `base`. Call `add` for every pushed
 * record and `refresh` after replacing one with its merge result.
 */
export class ModelMatchIndex {
    private byId = new Map<string, number>();
    private byKnownId = new Map<string, number>();
    private byRepo: Buckets = new Map();
    private byUrl: Buckets = new Map();
    private byName: Buckets = new Map();

    constructor(models: Model[]) {
        models.forEach((model, index) => this.add(model, index));
    }

    add(model: Model, index: number) {
        setFirst(this.byId, model.id, index);
        this.refresh(model, index);
    }

    /** Re-register what a merge may have filled in (its own name and id never change). */
    refresh(model: Model, index: number) {
        allNames(model).forEach(name => addToBucket(this.byName, name, index));
        matchIds(model).forEach(id => setFirst(this.byKnownId, id, index));
        addToBucket(this.byRepo, repoKey(model.repo), index);
        addToBucket(this.byUrl, model.url, index);
    }

    find(arr: Model[], inc: Model, autoMergeDuplicates: boolean): number {
        if (inc.id) {
            const hit = this.byId.get(inc.id);
            if (hit !== undefined) return hit;
        }
        const merged = matchIds(inc)
            .map(id => this.byKnownId.get(id))
            .filter((index): index is number => index !== undefined);
        if (merged.length > 0) return Math.min(...merged);

        for (const [buckets, key] of [[this.byRepo, repoKey(inc.repo)], [this.byUrl, inc.url]] as const) {
            const hit = key ? buckets.get(key)?.find(index => linkIsIdentity(arr[index], inc)) : undefined;
            if (hit !== undefined) return hit;
        }
        if (!autoMergeDuplicates) return -1;

        const names = allNames(inc);
        const hits = names
            .map(name => this.byName.get(name)?.find(index => sameByName(inc, names, arr[index])))
            .filter((index): index is number => index !== undefined);
        return hits.length > 0 ? Math.min(...hits) : -1;
    }
}
