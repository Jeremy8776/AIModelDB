/**
 * Merges model records: how two records for one model become one
 * (`mergeRecords`), and how a batch goes into a list (`performMergeBatch`).
 * Which records belong together is decided in ./modelMatch.
 */
import { hasLicenseName, UNKNOWN_LICENSE } from '../services/api/utils/license-utils';
import { Domain, LicenseInfo, Model, BenchmarkEntry } from '../types';
import { AGENT_SOURCE, primarySource } from './agentSource';
import { dateValue } from './compare';
import { mergeDownloads } from './downloadStats';
import { ModelMatchIndex } from './modelMatch';
import { asSupplement } from './modelsDev';
import { clearNsfw, markNsfw } from './nsfwOverride';
import { baseOfVariantId } from './openRouterVariants';
import { mergePricing } from './pricingMerge';
import { withMergedIds } from './recordIds';
import { mergeRetirements } from './retirement';

export { AGENT_SOURCE, primarySource } from './agentSource';
export { canonicalVendor, domainsCompatible, matchExistingIndex, providersAllowNameMerge } from './modelMatch';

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
 * Domain for a merged record. Existing wins, except where incoming is a
 * refinement: "Other" gives way to any real domain, and inside the language
 * family the more specific label wins. This is what lets a re-sync move a
 * stored "VLM" record to "Multimodal". "Decision" also wins there: hubs file
 * decision models under the language model they are built on. The legacy "Vision" label
 * has no filter, so it gives way too.
 */
export const pickMergedDomain = (existing?: Domain | null, incoming?: Domain | null): Domain => {
    if (!existing) return incoming || 'Other';
    if (!incoming) return existing;
    if (existing === 'Other' || (existing === 'Vision' && incoming !== 'Other')) return incoming;
    const exRank = LANGUAGE_DOMAIN_RANK[existing];
    const incRank = LANGUAGE_DOMAIN_RANK[incoming];
    if (exRank && (incoming === 'Decision' || (incRank && incRank > exRank))) return incoming;
    return existing;
};

/** Single-value text a source sends when it does not know: "0", "unknown", "n/a". */
export const isPlaceholderText = (value: string): boolean => /^(0|unknown|n\/a|none|-)$/i.test(value.trim());

/**
 * Licence names that say nothing about the actual terms: Ollama's generic
 * "Open Weights" and Hugging Face's "other" tag. They never replace a real
 * licence, in either merge order.
 */
const PLACEHOLDER_LICENSE_NAMES = /^(unknown|open weights|other|license:other)$/i;

/**
 * Hosts run other makers' models, often with a lower limit of their own, and Ollama lists every
 * size of a family. They fill an empty size or context window, and never replace one that came
 * from another source. Without this rule the source that answered last won.
 */
const HOST_SOURCES = new Set([
    'Azure AI Foundry', 'AWS Bedrock', 'Groq', 'Cerebras', 'Together AI', 'Fireworks AI', 'DeepInfra', 'NVIDIA NIM', 'Ollama Library',
]);
const sourcesOf = (model: Model): string[] => (model.source || '').split(',').map(s => s.trim()).filter(Boolean);
const isOnlyHosted = (model: Model): boolean => {
    const sources = sourcesOf(model);
    return sources.length > 0 && sources.every(source => HOST_SOURCES.has(source));
};
/** Hugging Face counts the weights. Nobody else's number is better. */
const countsWeights = (model: Model): boolean => sourcesOf(model).includes('HuggingFace');

/** The stand-in licence of a closed model that is sold through an API (COMMERCIAL_API_LICENSE). */
export const isApiLicense = (license?: LicenseInfo | null): boolean =>
    license?.name === 'Proprietary' && (license.notes || '').startsWith('Commercial API access');

/**
 * The stand-in against the facts of the merged record: a model with open weights is not
 * proprietary, and "closed, sold through an API" says more than "unknown" for one without.
 */
const settleApiLicense = (license: LicenseInfo, openWeights: boolean, candidates: (LicenseInfo | undefined)[]): LicenseInfo => {
    if (openWeights) return isApiLicense(license) ? UNKNOWN_LICENSE : license;
    return hasLicenseName(license) ? license : candidates.find(isApiLicense) ?? license;
};

/** True when a licence carries no real information about the model itself. */
export const isPlaceholderLicense = (license?: LicenseInfo | null): boolean => {
    if (!license?.name || PLACEHOLDER_LICENSE_NAMES.test(license.name.trim())) return true;
    return isApiLicense(license);
};

/** The earlier or later of two dates. A real date always beats text that is not one. */
const pickDate = <T extends string | null | undefined>(existing: T, incoming: T, which: 'earliest' | 'latest'): T => {
    const a = dateValue(existing);
    const b = dateValue(incoming);
    if (a === null && b === null) return existing || incoming;
    if (a === null) return incoming;
    if (b === null) return existing;
    return (which === 'earliest' ? a < b : a > b) ? existing : incoming;
};

const RELEASE_TAGS = ['unreleased', 'future-release'];

/**
 * Makes the 'unreleased' and 'future-release' tags agree with release_date:
 * added while the date is in the future, removed once it has passed. Without a
 * usable date the tags stay as they are, and hand-edited tags are never touched.
 */
export const applyFutureDateTags = (model: Model, now = new Date()): Model => {
    const released = dateValue(model.release_date);
    if (released === null || model.editedFields?.includes('tags')) return model;
    const tags = model.tags || [];
    if (released > now.getTime()) {
        const missing = RELEASE_TAGS.filter(tag => !tags.includes(tag));
        return missing.length > 0 ? { ...model, tags: [...tags, ...missing] } : model;
    }
    return tags.some(tag => RELEASE_TAGS.includes(tag))
        ? { ...model, tags: tags.filter(tag => !RELEASE_TAGS.includes(tag)) }
        : model;
};

/** The user's own NSFW decision settles the flag and the tag, whatever a source sends. */
const applyNsfwDecision = (model: Model): Model => {
    if (!model.nsfwOverride) return model;
    return model.nsfwOverride === 'flagged' ? markNsfw(model) : clearNsfw(model);
};

export const mergeRecords = (existing: Model, fetched: Model): Model => {
    const incoming = asSupplement(existing, fetched, !isPlaceholderLicense(existing.license));
    // ═══════════════════════════════════════════════════════════════════════════
    // MERGE STRATEGY (V3):
    // 1. USER EDITS WIN: any field in existing.editedFields is preserved as-is.
    //    Protects manual edits from being clobbered by subsequent syncs.
    // 2. IDENTITY: name, provider, id stay with existing — the record's anchor.
    // 3. DYNAMIC FIELDS: incoming wins (parameters, context_window, description,
    //    license, etc.) — sync brings fresh data.
    // 4. ENGLISH PREFERRED: descriptions prefer non-CJK over CJK regardless of
    //    direction, since the app surfaces English to users.
    // 5. ACCUMULATING FIELDS: tags, links, hosting.providers, images,
    //    usage_restrictions, benchmarks unioned across both records. Prices too,
    //    except that a source's new price replaces its old one (pricingMerge.ts).
    // 6. USER FLAGS: a favourite on either record survives, and so does the
    //    user's NSFW decision.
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
    const hostOnly = isOnlyHosted(incoming) && !isOnlyHosted(existing);
    const keepsSize = hasNumericValue(existing.parameters) && !isIncomingProtected('parameters')
        && (hostOnly || (countsWeights(existing) && !countsWeights(incoming)));
    const keepsContext = hasNumericValue(existing.context_window) && !isIncomingProtected('context_window') && hostOnly;
    merged.parameters = keepsSize ? existing.parameters : pick('parameters', existing.parameters, incoming.parameters, hasNumericValue);
    merged.context_window = keepsContext ? existing.context_window : pick('context_window', existing.context_window, incoming.context_window, hasNumericValue);
    if (incoming.max_output) merged.max_output = pick('max_output', existing.max_output, incoming.max_output);
    if (incoming.knowledge_cutoff) merged.knowledge_cutoff = pick('knowledge_cutoff', existing.knowledge_cutoff, incoming.knowledge_cutoff);
    if (incoming.retirements) {
        merged.retirements = mergeRetirements(existing.retirements, incoming.retirements);
        if (!merged.retirements) delete merged.retirements;
    }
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
    if (isExistingProtected('release_date')) {
        merged.release_date = existing.release_date;
    } else if (isIncomingProtected('release_date') && hasValue(incoming.release_date)) {
        merged.release_date = incoming.release_date;
    } else {
        merged.release_date = pickDate(existing.release_date, incoming.release_date, 'earliest');
    }
    merged.updated_at = pickDate(existing.updated_at, incoming.updated_at, 'latest');

    // 5. Downloads — sum across sources via source_stats
    Object.assign(merged, mergeDownloads(existing, incoming));
    if (isExistingProtected('downloads')) merged.downloads = existing.downloads;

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

    // 7. Pricing — a new price replaces the same source's old one
    merged.pricing = isExistingProtected('pricing')
        ? existing.pricing
        : mergePricing(existing.pricing, incoming.pricing);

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
        // The link and notes describe one licence, so they do not carry over to another.
        const stored = !incoming.license?.name || incoming.license.name === existing.license?.name ? existing.license : undefined;
        merged.license = {
            name: incoming.license?.name || existing.license?.name || 'Unknown',
            type: incoming.license?.type || existing.license?.type || 'Custom',
            commercial_use: incoming.license?.commercial_use ?? existing.license?.commercial_use ?? false,
            attribution_required: incoming.license?.attribution_required ?? existing.license?.attribution_required ?? false,
            share_alike: incoming.license?.share_alike ?? existing.license?.share_alike ?? false,
            copyleft: incoming.license?.copyleft ?? existing.license?.copyleft ?? false,
            url: incoming.license?.url || stored?.url || undefined,
            notes: incoming.license?.notes || stored?.notes || undefined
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

    if (!isExistingProtected('license')) {
        merged.license = settleApiLicense(merged.license, merged.hosting.weights_available, [existing.license, incoming.license]);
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

    // 11. User-set flags — kept from either record
    if (existing.isFavorite || incoming.isFavorite) merged.isFavorite = true;
    if (existing.isNSFWFlagged || incoming.isNSFWFlagged) merged.isNSFWFlagged = true;
    const nsfwOverride = existing.nsfwOverride ?? incoming.nsfwOverride;
    if (nsfwOverride) merged.nsfwOverride = nsfwOverride;
    if (existing.flaggedImageUrls) {
        merged.flaggedImageUrls = Array.from(new Set([...existing.flaggedImageUrls, ...(incoming.flaggedImageUrls || [])]));
    }

    // 12. editedFields — preserve both existing edits and imported custom locks.
    if (editedFields.size > 0) {
        merged.editedFields = Array.from(editedFields);
    }

    // 13. Values that follow from the merged facts
    return withMergedIds(applyNsfwDecision(applyFutureDateTags(merged)), existing, incoming);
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
 * replaced by an empty value. OpenRouter variants go last, so that the row keeps
 * the name and id of the model and not those of its free version.
 */
export const dedupe = (items: Model[]): Model[] => {
    const models = (items || []).filter(Boolean);
    const isVariant = (model: Model) => baseOfVariantId(model.id || '') !== null;
    return performMergeBatch([], [...models.filter(m => !isVariant(m)), ...models.filter(isVariant)], true).models;
};
