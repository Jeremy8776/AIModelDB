import { Domain, LicenseInfo, Model, Pricing, BenchmarkEntry, isLanguageDomain } from '../types';
import { normalizeNameForMatch } from './format';

// Detects CJK characters (Han, Hiragana, Katakana, Hangul). Used to prefer
// English (non-CJK) descriptions when merging records from mixed-locale sources.
const CJK_REGEX = /[一-鿿぀-ヿ가-힯]/;
const isCJK = (s?: string | null): boolean => !!s && CJK_REGEX.test(s);

/**
 * Choose between two descriptions in the same locale. The longer text wins,
 * measured after collapsing white space; on a tie the incoming one wins because
 * it is fresher. This stops a source that writes a generated one-line
 * description from replacing a fuller one.
 * shortcut: length stands in for quality; upgrade if a source starts padding text.
 */
export const pickRicherDescription = (existing: string, incoming: string): string => {
    const weight = (s: string) => s.replace(/\s+/g, ' ').trim().length;
    return weight(incoming) >= weight(existing) ? incoming : existing;
};

// Specificity of the chat-style domains. A higher rank is the more informed
// label: sources with no capability data fall back to LLM, and older syncs
// labelled every image-capable model VLM.
const LANGUAGE_DOMAIN_RANK: Partial<Record<Domain, number>> = { LLM: 1, VLM: 2, Multimodal: 3 };

/**
 * Can two records with these domains be the same model? Exact match, or both
 * in the LLM / VLM / Multimodal family (sources disagree on that label).
 */
export const domainsCompatible = (a?: Domain | null, b?: Domain | null): boolean => {
    if (!a || !b || a === b) return true;
    return isLanguageDomain(a) && isLanguageDomain(b);
};

/**
 * Domain for a merged record. Existing wins, except where incoming is a
 * refinement: "Other" gives way to any real domain, and inside the language
 * family the more specific label wins. This is what lets a re-sync move a
 * stored "VLM" record to "Multimodal".
 */
export const pickMergedDomain = (existing?: Domain | null, incoming?: Domain | null): Domain => {
    if (!existing) return incoming || 'Other';
    if (!incoming) return existing;
    if (existing === 'Other') return incoming;
    const exRank = LANGUAGE_DOMAIN_RANK[existing];
    const incRank = LANGUAGE_DOMAIN_RANK[incoming];
    if (exRank && incRank && incRank > exRank) return incoming;
    return existing;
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

/**
 * Source used for facts an agent wrote over MCP. It is a credit, not a data
 * source: it never becomes a record's primary source, so download counts and
 * link labels stay with the real sources.
 */
export const AGENT_SOURCE = 'mcp-agent';

/** First real source of a record ('' when the agent is its only source). */
export const primarySource = (source: string | null | undefined): string =>
    (source || '').split(',').map(s => s.trim()).find(s => s && s !== AGENT_SOURCE) ?? '';

/** Single-value text a source sends when it does not know: "0", "unknown", "n/a". */
export const isPlaceholderText = (value: string): boolean => /^(0|unknown|n\/a|none|-)$/i.test(value.trim());

/**
 * Licence names that say nothing about the actual terms: Ollama's generic
 * "Open Weights" and Hugging Face's "other" tag. They never replace a real
 * licence, in either merge order.
 */
const PLACEHOLDER_LICENSE_NAMES = /^(unknown|open weights|other|license:other)$/i;

/** True when a licence carries no real information about the model itself. */
export const isPlaceholderLicense = (license?: LicenseInfo | null): boolean => {
    if (!license?.name || PLACEHOLDER_LICENSE_NAMES.test(license.name.trim())) return true;
    return license.name === 'Proprietary' && (license.notes || '').startsWith('Commercial API access');
};

export const matchExistingIndex = (arr: Model[], inc: Model, autoMergeDuplicates: boolean): number => {
    // 1) Match by exact id
    let idx = arr.findIndex(e => e.id && inc.id && e.id === inc.id);
    if (idx !== -1) return idx;
    // 2) Match by repo
    if (inc.repo) {
        idx = arr.findIndex(e => e.repo && e.repo === inc.repo);
        if (idx !== -1) return idx;
    }
    // 3) Match by url
    if (inc.url) {
        idx = arr.findIndex(e => e.url && e.url === inc.url);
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

export const mergeRecords = (existing: Model, incoming: Model): Model => {
    // ═══════════════════════════════════════════════════════════════════════════
    // MERGE STRATEGY (V3):
    // 1. USER EDITS WIN: any field in existing.editedFields is preserved as-is.
    //    Protects manual edits from being clobbered by subsequent syncs.
    // 2. IDENTITY: name, provider, id stay with existing — the record's anchor.
    // 3. DYNAMIC FIELDS: incoming wins (parameters, context_window, description,
    //    license, etc.) — sync brings fresh data.
    // 4. ENGLISH PREFERRED: descriptions prefer non-CJK over CJK regardless of
    //    direction, since the app surfaces English to users.
    // 5. ACCUMULATING FIELDS: tags, pricing, links, hosting.providers, images,
    //    usage_restrictions, benchmarks unioned across both records.
    // ═══════════════════════════════════════════════════════════════════════════

    const existingEditedFields = new Set(existing.editedFields || []);
    const incomingEditedFields = new Set(incoming.editedFields || []);
    const editedFields = new Set([...existingEditedFields, ...incomingEditedFields]);
    const isExistingProtected = (field: string) => existingEditedFields.has(field);
    const isIncomingProtected = (field: string) => incomingEditedFields.has(field);
    const hasValue = <T>(value: T): boolean => value !== null && value !== undefined && value !== '';
    // For numeric-ish facts only (parameters, context window), a placeholder
    // ("0" context from Ollama, "unknown") is no value, so a sync cannot
    // overwrite a checked fact with it. Free text such as indemnity "None" is a
    // real value and keeps the plain check.
    const hasNumericValue = <T>(value: T): boolean => hasValue(value)
        && !(typeof value === 'string' && isPlaceholderText(value));

    // pick: protected → existing; else incoming if it has a value, else existing
    const pick = <T>(field: string, existingVal: T, incomingVal: T, has: (v: T) => boolean = hasValue): T => {
        if (isExistingProtected(field)) return existingVal;
        return has(incomingVal) ? incomingVal : existingVal;
    };

    const merged: Model = { ...existing } as Model;

    // 1. Sources — accumulate
    const sources = new Set<string>();
    existing.source.split(',').forEach(s => sources.add(s.trim()));
    incoming.source.split(',').forEach(s => sources.add(s.trim()));
    sources.delete('');
    // The agent credit goes last, so the first source is always a real one.
    merged.source = Array.from(sources)
        .sort((a, b) => Number(a === AGENT_SOURCE) - Number(b === AGENT_SOURCE) || a.localeCompare(b))
        .join(', ');

    // Links — accumulate, dedupe by normalized URL
    // Keyed by a case-folded URL for dedupe, but the stored URL keeps its case:
    // paths are case-sensitive on most hosts (Hugging Face, GitHub raw files).
    // Older versions stored links lowercased, so on a case-only clash the
    // incoming (fresher) casing repairs the stored URL; the label stays.
    const linkMap = new Map<string, { url: string; label: string }>();
    const addLink = (url: string | null | undefined, label: string, refreshCase = false) => {
        if (!url) return;
        const trimmed = url.trim().replace(/\/$/, '');
        const normalized = trimmed.toLowerCase();
        const entry = linkMap.get(normalized);
        if (!entry) linkMap.set(normalized, { url: trimmed, label });
        else if (refreshCase && entry.url !== trimmed) linkMap.set(normalized, { ...entry, url: trimmed });
    };
    const urlLabel = (m: Model) => primarySource(m.source) || 'Website';
    (existing.links || []).forEach(l => addLink(l.url, l.label));
    (incoming.links || []).forEach(l => addLink(l.url, l.label, true));
    addLink(existing.url, urlLabel(existing));
    addLink(existing.repo, 'Repository');
    addLink(incoming.url, urlLabel(incoming), true);
    addLink(incoming.repo, 'Repository', true);
    merged.links = Array.from(linkMap.values());

    // 2. Identity — existing wins (these anchor the record)
    merged.id = existing.id;
    merged.name = existing.name;
    merged.provider = existing.provider;
    merged.url = existing.url || incoming.url;
    merged.repo = existing.repo || incoming.repo;
    merged.domain = isExistingProtected('domain')
        ? existing.domain
        : pickMergedDomain(existing.domain, incoming.domain);

    // 3. Dynamic single-value fields — incoming wins unless protected
    merged.parameters = pick('parameters', existing.parameters, incoming.parameters, hasNumericValue);
    merged.context_window = pick('context_window', existing.context_window, incoming.context_window, hasNumericValue);
    merged.indemnity = pick('indemnity', existing.indemnity, incoming.indemnity);
    merged.data_provenance = pick('data_provenance', existing.data_provenance, incoming.data_provenance);

    // 3a. Description — prefer non-CJK; else the richer text; unless protected
    if (isExistingProtected('description')) {
        merged.description = existing.description;
    } else if (isIncomingProtected('description') && hasValue(incoming.description)) {
        merged.description = incoming.description;
    } else {
        const ex = existing.description;
        const inc = incoming.description;
        if (!inc) merged.description = ex;
        else if (!ex) merged.description = inc;
        else if (isCJK(ex) && !isCJK(inc)) merged.description = inc;
        else if (!isCJK(ex) && isCJK(inc)) merged.description = ex;
        else merged.description = pickRicherDescription(ex, inc);
    }

    // 4. Release date — earliest wins (true first appearance); updated_at — latest wins
    const exDate = existing.release_date ? new Date(existing.release_date) : null;
    const inDate = incoming.release_date ? new Date(incoming.release_date) : null;
    if (isExistingProtected('release_date')) {
        merged.release_date = existing.release_date;
    } else if (isIncomingProtected('release_date') && hasValue(incoming.release_date)) {
        merged.release_date = incoming.release_date;
    } else {
        merged.release_date = (exDate && inDate)
            ? (exDate < inDate ? existing.release_date : incoming.release_date)
            : (existing.release_date || incoming.release_date);
    }
    const exUp = existing.updated_at ? new Date(existing.updated_at) : null;
    const inUp = incoming.updated_at ? new Date(incoming.updated_at) : null;
    merged.updated_at = (exUp && inUp)
        ? (exUp > inUp ? existing.updated_at : incoming.updated_at)
        : (existing.updated_at || incoming.updated_at);

    // 5. Downloads — sum across sources via source_stats
    const stats: Record<string, { downloads?: number; updated_at?: string }> = {
        ...(existing.source_stats || {}),
        ...(incoming.source_stats || {})
    };
    const addStat = (m: Model) => {
        const primary = primarySource(m.source);
        if (primary && m.downloads != null) {
            if (!stats[primary] || (m.updated_at && (!stats[primary].updated_at || new Date(m.updated_at) > new Date(stats[primary].updated_at!)))) {
                stats[primary] = { downloads: m.downloads, updated_at: m.updated_at || undefined };
            }
        }
    };
    addStat(existing);
    addStat(incoming);
    merged.source_stats = stats;
    merged.downloads = Object.values(stats).reduce((acc, curr) => acc + (curr.downloads || 0), 0) || null;

    // 6. Accumulating fields — union across both (unless protected)
    merged.tags = isExistingProtected('tags')
        ? existing.tags
        : Array.from(new Set([...(existing.tags || []), ...(incoming.tags || [])]));
    merged.usage_restrictions = isExistingProtected('usage_restrictions')
        ? existing.usage_restrictions
        : Array.from(new Set([...(existing.usage_restrictions || []), ...(incoming.usage_restrictions || [])]));
    merged.images = isExistingProtected('images')
        ? existing.images
        : Array.from(new Set([...(existing.images || []), ...(incoming.images || [])]));

    // 7. Pricing — accumulate with dedupe on composite key
    if (isExistingProtected('pricing')) {
        merged.pricing = existing.pricing;
    } else {
        const pricingKey = (p: Pricing) =>
            `${p.unit ?? ''}|${p.input ?? ''}|${p.output ?? ''}|${p.flat ?? ''}|${p.currency ?? ''}|${p.model ?? ''}`;
        const pricingMap = new Map<string, Pricing>();
        (existing.pricing || []).forEach(p => pricingMap.set(pricingKey(p), p));
        (incoming.pricing || []).forEach(p => pricingMap.set(pricingKey(p), p));
        merged.pricing = Array.from(pricingMap.values());
    }

    // 8. License — incoming wins per-field unless protected. A placeholder
    // (Unknown, or the generic "commercial API" licence a hosting provider
    // reports) never replaces a real licence from another source. When both are
    // placeholders the stored one stays, so two sources' placeholders do not
    // keep replacing each other.
    if (isExistingProtected('license')
        || (isPlaceholderLicense(incoming.license) && (!isPlaceholderLicense(existing.license) || existing.license?.name))) {
        merged.license = existing.license;
    } else if (isPlaceholderLicense(existing.license) && !isPlaceholderLicense(incoming.license)) {
        merged.license = incoming.license;
    } else {
        merged.license = {
            name: incoming.license?.name || existing.license?.name || 'Unknown',
            type: incoming.license?.type || existing.license?.type || 'Custom',
            commercial_use: incoming.license?.commercial_use ?? existing.license?.commercial_use ?? true,
            attribution_required: incoming.license?.attribution_required ?? existing.license?.attribution_required ?? false,
            share_alike: incoming.license?.share_alike ?? existing.license?.share_alike ?? false,
            copyleft: incoming.license?.copyleft ?? existing.license?.copyleft ?? false,
            url: incoming.license?.url || existing.license?.url || undefined,
            notes: incoming.license?.notes || existing.license?.notes || undefined
        };
    }

    // 9. Hosting — OR booleans, union providers (unless protected)
    if (isExistingProtected('hosting')) {
        merged.hosting = existing.hosting;
    } else {
        merged.hosting = {
            weights_available: Boolean(existing.hosting?.weights_available || incoming.hosting?.weights_available),
            api_available: Boolean(existing.hosting?.api_available || incoming.hosting?.api_available),
            on_premise_friendly: Boolean(existing.hosting?.on_premise_friendly || incoming.hosting?.on_premise_friendly),
            providers: Array.from(new Set([...(existing.hosting?.providers || []), ...(incoming.hosting?.providers || [])]))
        };
    }

    // 10. Benchmarks & analytics — incoming wins (fresher)
    merged.analytics = {
        ...(existing.analytics || {}),
        ...(incoming.analytics || {})
    };
    const benchmarkMap = new Map<string, BenchmarkEntry>();
    (existing.benchmarks || []).forEach(b => benchmarkMap.set(b.name, b));
    (incoming.benchmarks || []).forEach(b => benchmarkMap.set(b.name, b));
    merged.benchmarks = Array.from(benchmarkMap.values());

    // 11. User-set flags — always preserved from existing
    if (existing.isFavorite !== undefined) merged.isFavorite = existing.isFavorite;
    if (existing.isNSFWFlagged !== undefined) merged.isNSFWFlagged = existing.isNSFWFlagged;
    if (existing.flaggedImageUrls) {
        merged.flaggedImageUrls = Array.from(new Set([...existing.flaggedImageUrls, ...(incoming.flaggedImageUrls || [])]));
    }

    // 12. editedFields — preserve both existing edits and imported custom locks.
    if (editedFields.size > 0) {
        merged.editedFields = Array.from(editedFields);
    }

    return merged;
};

/**
 * Lookup tables that make `matchExistingIndex` O(1) per incoming record.
 *
 * `matchExistingIndex` scans the whole array up to four times per record, and its
 * fuzzy name pass re-normalises every existing name each time, so merging M records
 * into N costs O(N*M). With tens of thousands of models that froze the UI for
 * seconds per sync. This index returns exactly what `matchExistingIndex` would
 * (first match in array order, same predicates) from hash lookups:
 *
 *  - id / repo / url: first index holding that value
 *  - name: ascending indices per normalised name, filtered by the same
 *    domain/provider rules as the linear scan
 *
 * Invariants: indices are only ever appended or filled in (mergeRecords never
 * clears a url/repo and never changes id, name or provider), so maps stay valid
 * as the batch mutates `base`. Call `add` for every pushed record and `refresh`
 * after replacing one with its merge result.
 */
class ModelMatchIndex {
    private byId = new Map<string, number>();
    private byRepo = new Map<string, number>();
    private byUrl = new Map<string, number>();
    private byName = new Map<string, number[]>();
    private nameOf: string[] = [];

    constructor(models: Model[]) {
        models.forEach((model, index) => this.add(model, index));
    }

    private static setFirst(map: Map<string, number>, key: string | null | undefined, index: number) {
        if (!key) return;
        const current = map.get(key);
        if (current === undefined || index < current) map.set(key, index);
    }

    add(model: Model, index: number) {
        ModelMatchIndex.setFirst(this.byId, model.id, index);
        ModelMatchIndex.setFirst(this.byRepo, model.repo, index);
        ModelMatchIndex.setFirst(this.byUrl, model.url, index);
        const base = normalizeNameForMatch(model.name);
        this.nameOf[index] = base;
        const bucket = this.byName.get(base);
        if (bucket) bucket.push(index);
        else this.byName.set(base, [index]);
    }

    /** Re-register url/repo that a merge may have filled in (name and id never change). */
    refresh(model: Model, index: number) {
        ModelMatchIndex.setFirst(this.byRepo, model.repo, index);
        ModelMatchIndex.setFirst(this.byUrl, model.url, index);
    }

    find(arr: Model[], inc: Model, autoMergeDuplicates: boolean): number {
        if (inc.id) {
            const hit = this.byId.get(inc.id);
            if (hit !== undefined) return hit;
        }
        if (inc.repo) {
            const hit = this.byRepo.get(inc.repo);
            if (hit !== undefined) return hit;
        }
        if (inc.url) {
            const hit = this.byUrl.get(inc.url);
            if (hit !== undefined) return hit;
        }
        if (!autoMergeDuplicates) return -1;

        const incBase = normalizeNameForMatch(inc.name);
        if (!incBase || incBase.length < 3) return -1;
        const bucket = this.byName.get(incBase);
        if (!bucket) return -1;

        for (const idx of bucket) {
            const e = arr[idx];
            const sameDomain = domainsCompatible(inc.domain, e.domain);
            if (!sameDomain) continue;
            if (providersAllowNameMerge(inc, e, incBase.length)) return idx;
        }
        return -1;
    }
}

/** Adds the 'unreleased' and 'future-release' tags when release_date is in the future. */
export const applyFutureDateTags = (model: Model, now = new Date()): Model => {
    if (!model.release_date || !(new Date(model.release_date) > now)) return model;
    const tags = [...(model.tags || [])];
    if (!tags.includes('unreleased')) tags.push('unreleased');
    if (!tags.includes('future-release')) tags.push('future-release');
    return { ...model, tags };
};

export const performMergeBatch = (currentModels: Model[], newModels: Model[], autoMergeDuplicates: boolean) => {
    const base = [...currentModels];
    const index = new ModelMatchIndex(base);
    let added = 0;
    let updated = 0;
    let duplicates = 0;

    const now = new Date();
    newModels.forEach(inc => {
        const idx = index.find(base, inc, autoMergeDuplicates);
        if (idx === -1) {
            const tagged = applyFutureDateTags(inc, now);
            base.push(tagged);
            index.add(tagged, base.length - 1);
            added++;
        } else {
            // Match found: merge and count as updated. The match itself proves
            // the incoming record was a duplicate that needed reconciling.
            base[idx] = mergeRecords(base[idx], inc);
            index.refresh(base[idx], idx);
            updated++;
            duplicates++;
        }
    });

    return {
        models: base,
        added,
        updated,
        duplicates
    };
};

/**
 * Collapse a list so each model appears once. Records for the same model from
 * different sources go through `mergeRecords`: every source is credited, blanks
 * are filled from whichever source has the value, and nothing already known is
 * replaced by an empty value.
 */
export const dedupe = (items: Model[]): Model[] =>
    performMergeBatch([], (items || []).filter(Boolean), true).models;
