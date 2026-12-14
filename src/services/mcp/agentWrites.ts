/**
 * Write tools for agents connected over MCP: enrich_model and add_model.
 *
 * Agent input crosses a trust boundary, so every argument is parsed with zod
 * before it touches a record, and unknown keys are refused rather than dropped.
 * Writes go through the same merge as a sync (mergeRecords / performMergeBatch),
 * which gives these guarantees:
 * - fields the user edited by hand (editedFields) are never replaced;
 * - list fields (tags, benchmarks, pricing, links) are added to, not replaced:
 *   a benchmark or price the record already has is left as it is;
 * - the record credits the source "mcp-agent" after its real sources, so the
 *   agent never becomes the primary source;
 * - agent links are labelled as the agent's, so they cannot pass for a source.
 * Each write also records the agent's evidence URL as one link on the record,
 * replacing the previous one. An explicit release_date is a correction, so it
 * replaces the stored date (unless the user edited it).
 */
import { z } from 'zod';
import { DOMAINS, Domain, Model, LicenseInfo, Pricing, SELECTABLE_DOMAINS } from '../../types';
import {
    AGENT_SOURCE, applyFutureDateTags, mergeRecords, performMergeBatch, pickMergedDomain,
} from '../../utils/mergeLogic';

export { AGENT_SOURCE };
export const EVIDENCE_LABEL = 'Agent evidence';
const AGENT_LINK_PREFIX = 'Agent: ';

export const httpUrl = z.string().trim().max(2000).refine(value => {
    try {
        const { protocol } = new URL(value);
        return protocol === 'http:' || protocol === 'https:';
    } catch {
        return false;
    }
}, 'Must be an http(s) URL');

export const shortText = z.string().trim().min(1).max(200);

/** YYYY-MM-DD that is a real calendar day (2025-02-30 and 2025-13-01 are refused). */
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine(value => {
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}, 'Not a real date');

export const LicenseInput = z.object({
    name: shortText,
    url: httpUrl.optional(),
    type: z.enum(['OSI', 'Copyleft', 'Non-Commercial', 'Custom', 'Proprietary']).optional(),
    commercial_use: z.boolean().optional(),
    attribution_required: z.boolean().optional(),
    share_alike: z.boolean().optional(),
    copyleft: z.boolean().optional(),
    notes: z.string().max(1000).optional(),
}).strict();

export const ModelFieldsInput = z.object({
    description: z.string().trim().min(1).max(4000).optional(),
    provider: shortText.optional(),
    domain: z.enum(DOMAINS).optional(),
    url: httpUrl.optional(),
    repo: httpUrl.optional(),
    parameters: z.string().trim().min(1).max(40).optional(),
    context_window: z.string().trim().min(1).max(40).optional(),
    release_date: isoDate.optional(),
    data_provenance: z.string().trim().min(1).max(2000).optional(),
    license: LicenseInput.optional(),
    tags: z.array(shortText).max(50).optional(),
    usage_restrictions: z.array(z.string().trim().min(1).max(500)).max(50).optional(),
    benchmarks: z.array(z.object({
        name: shortText,
        score: z.union([z.number(), z.string().max(40)]),
        unit: z.string().max(40).optional(),
        source: z.string().max(2000).optional(),
    }).strict()).max(50).optional(),
    pricing: z.array(z.object({
        unit: z.string().max(80).optional(),
        input: z.number().nonnegative().optional(),
        output: z.number().nonnegative().optional(),
        flat: z.number().nonnegative().optional(),
        currency: z.string().max(10).optional(),
        notes: z.string().max(500).optional(),
        url: httpUrl.optional(),
    }).strict()).max(20).optional(),
    links: z.array(z.object({ label: shortText, url: httpUrl }).strict()).max(20).optional(),
    hosting: z.object({
        weights_available: z.boolean().optional(),
        api_available: z.boolean().optional(),
        on_premise_friendly: z.boolean().optional(),
        providers: z.array(shortText).max(50).optional(),
    }).strict().optional(),
}).strict();

const EnrichInput = z.object({
    id: z.string().min(1),
    fields: ModelFieldsInput,
    evidence_url: httpUrl,
}).strict();

// New records use the domains the app's pickers offer; the legacy "Vision"
// stays valid for enrich_model so old records can still be enriched.
const AddInput = ModelFieldsInput.extend({
    name: shortText,
    domain: z.enum(SELECTABLE_DOMAINS as [Domain, ...Domain[]]),
    evidence_url: httpUrl,
}).strict();

type ModelFields = z.infer<typeof ModelFieldsInput>;

/** Throws a readable message an agent can act on, rather than a zod dump. */
export function parseArgs<T>(schema: z.ZodType<T>, args: unknown): T {
    const result = schema.safeParse(args);
    if (result.success) return result.data;
    const problems = result.error.issues.slice(0, 5).map(issue => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    throw new Error(`Invalid arguments. ${problems.join('; ')}`);
}

/**
 * The agent's licence as a LicenseInfo. When it names the licence the record
 * already has, flags it left out keep their stored values, so confirming a
 * licence by name does not reset its terms. Otherwise unknown terms read as the
 * safest case: no commercial use.
 */
export function toLicense(input: z.infer<typeof LicenseInput>, previous?: LicenseInfo | null): LicenseInfo {
    const same = previous?.name?.trim().toLowerCase() === input.name.trim().toLowerCase() ? previous : undefined;
    return {
        name: input.name,
        url: input.url ?? same?.url ?? null,
        type: input.type ?? same?.type ?? 'Custom',
        commercial_use: input.commercial_use ?? same?.commercial_use ?? false,
        attribution_required: input.attribution_required ?? same?.attribution_required ?? false,
        share_alike: input.share_alike ?? same?.share_alike ?? false,
        copyleft: input.copyleft ?? same?.copyleft ?? false,
        notes: input.notes ?? same?.notes ?? null,
    };
}

const UNKNOWN_LICENSE: LicenseInfo = { name: 'Unknown', type: 'Custom', commercial_use: false, attribution_required: false, share_alike: false, copyleft: false };

/** A price without its label, so the same price under another label is not added twice. */
const priceKey = (p: Pricing) => `${p.unit ?? ''}|${p.input ?? ''}|${p.output ?? ''}|${p.flat ?? ''}|${(p.currency ?? '').toUpperCase()}`;

/** An agent's link label, marked as the agent's so it cannot pass for a source such as "Hugging Face". */
const agentLabel = (label: string) => `${AGENT_LINK_PREFIX}${label.replace(/^agent:\s*/i, '')}`;

/** The agent's facts as a Model-shaped record credited to AGENT_SOURCE. */
function agentRecord(base: Model, fields: ModelFields, evidenceUrl: string): Model {
    const storedBenchmarks = new Set((base.benchmarks ?? []).map(b => b.name.trim().toLowerCase()));
    const storedPrices = new Set((base.pricing ?? []).map(priceKey));
    return {
        ...base,
        source: AGENT_SOURCE,
        description: fields.description ?? null,
        domain: fields.domain ?? base.domain,
        url: fields.url ?? null,
        repo: fields.repo ?? null,
        parameters: fields.parameters ?? null,
        context_window: fields.context_window ?? null,
        release_date: fields.release_date ?? null,
        updated_at: null,
        data_provenance: fields.data_provenance ?? null,
        license: fields.license ? toLicense(fields.license, base.license) : base.license ?? UNKNOWN_LICENSE,
        tags: fields.tags ?? [],
        usage_restrictions: fields.usage_restrictions ?? [],
        benchmarks: (fields.benchmarks ?? [])
            .filter(b => !storedBenchmarks.has(b.name.trim().toLowerCase()))
            .map(b => ({ ...b, source: b.source ?? evidenceUrl })),
        pricing: (fields.pricing ?? []).filter(p => !storedPrices.has(priceKey(p))),
        links: [
            ...(fields.links ?? []).map(l => ({ label: agentLabel(l.label), url: l.url })),
            { label: EVIDENCE_LABEL, url: evidenceUrl },
        ],
        hosting: {
            weights_available: fields.hosting?.weights_available ?? false,
            api_available: fields.hosting?.api_available ?? false,
            on_premise_friendly: fields.hosting?.on_premise_friendly ?? false,
            providers: fields.hosting?.providers ?? [],
        },
        images: [],
        downloads: null,
        source_stats: {},
        analytics: {},
        editedFields: [],
    };
}

const COMPARED_FIELDS: (keyof Model)[] = [
    'description', 'provider', 'domain', 'url', 'repo', 'parameters', 'context_window', 'release_date',
    'data_provenance', 'license', 'tags', 'usage_restrictions', 'benchmarks', 'pricing', 'links', 'hosting', 'source',
];

/**
 * Comparable form: empty lists, nulls and undefined all read as "no value",
 * and object keys are sorted, so the same values built in another key order
 * compare equal.
 */
export function comparable(value: unknown): string {
    return JSON.stringify(value ?? null, (_key, v) => {
        if (v === null || (Array.isArray(v) && v.length === 0)) return undefined;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
            return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
        }
        return v;
    }) ?? 'null';
}

export function changedFields(before: Model, after: Model): string[] {
    return COMPARED_FIELDS.filter(key => comparable(before[key]) !== comparable(after[key]));
}

/** A URL as the merge keys it: trimmed, no trailing slash, case-folded. */
const linkKey = (url: string) => url.trim().replace(/\/$/, '').toLowerCase();

/** Link URLs a record shows other than the evidence entry, including its url and repo. */
const factLinks = (m: Model) => new Set([
    ...(m.links ?? []).filter(l => l.label !== EVIDENCE_LABEL).map(l => l.url),
    m.url, m.repo,
].filter((u): u is string => Boolean(u)).map(linkKey));

export interface WriteOutcome {
    value: Record<string, unknown>;
    models: Model[];
}

export function enrichModel(models: Model[], args: unknown): WriteOutcome {
    const { id, fields, evidence_url } = parseArgs(EnrichInput, args);
    const index = models.findIndex(m => m.id === id);
    if (index === -1) throw new Error(`No model with id "${id}". Use search_models to find the id.`);
    const existing = models[index];
    const edited = (field: string) => Boolean(existing.editedFields?.includes(field));

    let merged = mergeRecords(existing, agentRecord(existing, fields, evidence_url));
    // mergeRecords keeps identity fields from the existing record. A blank provider is a gap, not identity.
    if (!existing.provider && fields.provider && !edited('provider')) merged.provider = fields.provider;
    // A sync keeps the earliest date; an agent's evidenced date is a correction.
    if (fields.release_date && !edited('release_date')) merged.release_date = fields.release_date;
    // Facts the agent did not send stay exactly as stored.
    if (!fields.license) merged.license = existing.license;
    if (!fields.hosting) merged.hosting = existing.hosting;
    // One evidence link per record: the latest replaces the earlier ones.
    merged.links = (merged.links ?? []).filter(l => l.label !== EVIDENCE_LABEL || linkKey(l.url) === linkKey(evidence_url));
    merged = applyFutureDateTags(merged);

    const changed = changedFields(existing, merged).filter(field => field !== 'source' && field !== 'links');
    const before = factLinks(existing);
    if ([...factLinks(merged)].some(url => !before.has(url))) changed.push('links');
    const kept = Object.keys(fields).filter(edited);
    if (changed.length === 0) {
        return { value: { id, changed: [], kept_user_edits: kept, note: 'Nothing new: the record already had these facts.' }, models };
    }
    const next = models.slice();
    next[index] = merged;
    return { value: { id, changed, kept_user_edits: kept }, models: next };
}

function slug(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

/**
 * An id no stored record has. The slug drops punctuation and non-Latin
 * letters, so different names can share one; a counter keeps them apart.
 * A genuine duplicate is still caught by the merge's name match.
 */
function uniqueId(models: Model[], base: string): string {
    const taken = new Set(models.map(m => m.id));
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    return id;
}

export function addModel(models: Model[], args: unknown): WriteOutcome {
    const input = parseArgs(AddInput, args);
    const { name, evidence_url, ...fields } = input;
    const id = uniqueId(models, `${AGENT_SOURCE}-${slug(`${fields.provider ?? ''} ${name}`) || 'model'}`);
    const skeleton = { id, name, provider: fields.provider ?? null, domain: pickMergedDomain(null, fields.domain) } as Model;
    const record = { ...agentRecord(skeleton, fields, evidence_url), provider: fields.provider ?? null };

    const result = performMergeBatch(models, [record], true);
    if (result.added === 1) {
        return { value: { id, status: 'added' }, models: result.models };
    }
    // Merged into an existing record: report which one.
    const matched = result.models.find((m, i) => m !== models[i]);
    return { value: { id: matched?.id ?? id, status: 'merged_into_existing' }, models: result.models };
}
