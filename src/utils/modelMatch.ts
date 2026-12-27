/**
 * Decides whether an incoming model is one the list already holds.
 *
 * `matchExistingIndex` is the rule book, written as a plain scan.
 * `ModelMatchIndex` gives the same answers from hash lookups for large merges.
 * The two must always agree: see mergeLogic.index.test.ts.
 *
 * Order of the rules, first hit wins:
 *  1. the same id;
 *  2. an id that was merged into the stored record earlier (see recordIds.ts);
 *  3. the same repo, then the same url, unless the stored record already
 *     stands for another record of the same source. Sources reuse one docs page
 *     or one repository for many models, so an equal link is then no proof;
 *  4. the same normalised name, only when auto-merge is on.
 */
import { Domain, Model, isLanguageDomain } from '../types';
import { realSources } from './agentSource';
import { normalizeNameForMatch } from './format';
import { isAnotherRecordOfSameSource, knownIds } from './recordIds';

/**
 * Can two records with these domains be the same model? Exact match, or both
 * in the LLM / VLM / Multimodal family (sources disagree on that label).
 */
export const domainsCompatible = (a?: Domain | null, b?: Domain | null): boolean => {
    if (!a || !b || a === b) return true;
    return isLanguageDomain(a) && isLanguageDomain(b);
};

// Sources where anyone can upload a model under any name.
const USER_UPLOAD_SOURCES = new Set(['huggingface', 'civitai', 'civitasbay', 'github']);
const fromUserUploadHub = (m: Model): boolean =>
    (m.source || '').toLowerCase().split(',').some(s => USER_UPLOAD_SOURCES.has(s.trim()));

// Hub organisation names for vendors whose API name differs.
// shortcut: a short hand-kept table; unknown vendors must match exactly, which
// errs towards two rows, never towards a wrong merge.
const VENDOR_ALIASES: Record<string, string> = {
    metallama: 'meta', facebook: 'meta', mistralai: 'mistral', deepseekai: 'deepseek',
    googledeepmind: 'google', qwen: 'alibaba', alibabanlp: 'alibaba', stabilityai: 'stability',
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

const modelSources = (model: Model): string[] => realSources(model.source).map(s => s.toLowerCase());

/** May an equal repo or url join these two records? */
const linkIsIdentity = (existing: Model, incoming: Model): boolean =>
    !isAnotherRecordOfSameSource(existing, incoming, modelSources);

export const matchExistingIndex = (arr: Model[], inc: Model, autoMergeDuplicates: boolean): number => {
    // 1) Match by exact id
    let idx = arr.findIndex(e => e.id && inc.id && e.id === inc.id);
    if (idx !== -1) return idx;
    // 2) Match by an id merged earlier
    const incomingIds = new Set(knownIds(inc));
    if (incomingIds.size > 0) {
        idx = arr.findIndex(e => knownIds(e).some(id => incomingIds.has(id)));
        if (idx !== -1) return idx;
    }
    // 3) Match by repo, then by url
    if (inc.repo) {
        idx = arr.findIndex(e => e.repo && e.repo === inc.repo && linkIsIdentity(e, inc));
        if (idx !== -1) return idx;
    }
    if (inc.url) {
        idx = arr.findIndex(e => e.url && e.url === inc.url && linkIsIdentity(e, inc));
        if (idx !== -1) return idx;
    }
    // 4) Optional fuzzy name matching
    if (autoMergeDuplicates) {
        const incBase = normalizeNameForMatch(inc.name);
        if (incBase) {
            // Require a minimum name length to avoid merging generic names like "chat"
            if (incBase.length < 3) return -1;

            idx = arr.findIndex(e =>
                // Same domain family (don't merge ImageGen 'Llama' with LLM 'Llama'),
                // same normalised name, and a provider check that suits the sources.
                domainsCompatible(inc.domain, e.domain)
                && normalizeNameForMatch(e.name) === incBase
                && providersAllowNameMerge(inc, e, incBase.length));
            if (idx !== -1) return idx;
        }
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
        addToBucket(this.byName, normalizeNameForMatch(model.name), index);
        this.refresh(model, index);
    }

    /** Re-register what a merge may have filled in (name and id never change). */
    refresh(model: Model, index: number) {
        knownIds(model).forEach(id => setFirst(this.byKnownId, id, index));
        addToBucket(this.byRepo, model.repo, index);
        addToBucket(this.byUrl, model.url, index);
    }

    find(arr: Model[], inc: Model, autoMergeDuplicates: boolean): number {
        if (inc.id) {
            const hit = this.byId.get(inc.id);
            if (hit !== undefined) return hit;
        }
        const merged = knownIds(inc)
            .map(id => this.byKnownId.get(id))
            .filter((index): index is number => index !== undefined);
        if (merged.length > 0) return Math.min(...merged);

        for (const [buckets, key] of [[this.byRepo, inc.repo], [this.byUrl, inc.url]] as const) {
            const hit = key ? buckets.get(key)?.find(index => linkIsIdentity(arr[index], inc)) : undefined;
            if (hit !== undefined) return hit;
        }
        if (!autoMergeDuplicates) return -1;

        const incBase = normalizeNameForMatch(inc.name);
        if (!incBase || incBase.length < 3) return -1;
        return this.byName.get(incBase)?.find(index =>
            domainsCompatible(inc.domain, arr[index].domain)
            && providersAllowNameMerge(inc, arr[index], incBase.length)) ?? -1;
    }
}
