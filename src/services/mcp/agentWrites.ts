/**
 * Write tools for agents connected over MCP: enrich_model and add_model.
 *
 * Agent input crosses a trust boundary, so every argument is parsed with zod
 * before it touches a record. Writes go through the same merge as a sync
 * (mergeRecords / performMergeBatch), which gives three guarantees:
 * - fields the user edited by hand (editedFields) are never replaced;
 * - list fields (tags, benchmarks, pricing, links) are added to, not replaced;
 * - the record credits the source "mcp-agent" next to its other sources.
 * Each write also records the agent's evidence URL as a link on the record.
 */
import { z } from 'zod';
import { DOMAINS, Model, LicenseInfo } from '../../types';
import { mergeRecords, performMergeBatch, pickMergedDomain } from '../../utils/mergeLogic';

export const AGENT_SOURCE = 'mcp-agent';
const EVIDENCE_LABEL = 'Agent evidence';

export const httpUrl = z.string().trim().max(2000).refine(value => {
    try {
        const { protocol } = new URL(value);
        return protocol === 'http:' || protocol === 'https:';
    } catch {
        return false;
    }
}, 'Must be an http(s) URL');

export const shortText = z.string().trim().min(1).max(200);

export const LicenseInput = z.object({
    name: shortText,
    url: httpUrl.optional(),
    type: z.enum(['OSI', 'Copyleft', 'Non-Commercial', 'Custom', 'Proprietary']).optional(),
    commercial_use: z.boolean().optional(),
    attribution_required: z.boolean().optional(),
    share_alike: z.boolean().optional(),
    copyleft: z.boolean().optional(),
    notes: z.string().max(1000).optional(),
});

export const ModelFieldsInput = z.object({
    description: z.string().trim().min(1).max(4000).optional(),
    provider: shortText.optional(),
    domain: z.enum(DOMAINS).optional(),
    url: httpUrl.optional(),
    repo: httpUrl.optional(),
    parameters: z.string().trim().min(1).max(40).optional(),
    context_window: z.string().trim().min(1).max(40).optional(),
    release_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional(),
    data_provenance: z.string().trim().min(1).max(2000).optional(),
    license: LicenseInput.optional(),
    tags: z.array(shortText).max(50).optional(),
    usage_restrictions: z.array(z.string().trim().min(1).max(500)).max(50).optional(),
    benchmarks: z.array(z.object({
        name: shortText,
        score: z.union([z.number(), z.string().max(40)]),
        unit: z.string().max(40).optional(),
        source: z.string().max(2000).optional(),
    })).max(50).optional(),
    pricing: z.array(z.object({
        unit: z.string().max(80).optional(),
        input: z.number().nonnegative().optional(),
        output: z.number().nonnegative().optional(),
        flat: z.number().nonnegative().optional(),
        currency: z.string().max(10).optional(),
        notes: z.string().max(500).optional(),
        url: httpUrl.optional(),
    })).max(20).optional(),
    links: z.array(z.object({ label: shortText, url: httpUrl })).max(20).optional(),
    hosting: z.object({
        weights_available: z.boolean().optional(),
        api_available: z.boolean().optional(),
        on_premise_friendly: z.boolean().optional(),
        providers: z.array(shortText).max(50).optional(),
    }).optional(),
}).strict();

const EnrichInput = z.object({
    id: z.string().min(1),
    fields: ModelFieldsInput,
    evidence_url: httpUrl,
});

const AddInput = ModelFieldsInput.extend({
    name: shortText,
    domain: z.enum(DOMAINS),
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

export function toLicense(input: z.infer<typeof LicenseInput>): LicenseInfo {
    return {
        name: input.name,
        url: input.url ?? null,
        type: input.type ?? 'Custom',
        // Unknown terms read as the safest case: no commercial use.
        commercial_use: input.commercial_use ?? false,
        attribution_required: input.attribution_required ?? false,
        share_alike: input.share_alike ?? false,
        copyleft: input.copyleft ?? false,
        notes: input.notes ?? null,
    };
}

/** The agent's facts as a Model-shaped record credited to AGENT_SOURCE. */
function agentRecord(base: Model, fields: ModelFields, evidenceUrl: string): Model {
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
        license: fields.license ? toLicense(fields.license) : { name: 'Unknown', type: 'Custom', commercial_use: false, attribution_required: false, share_alike: false, copyleft: false },
        tags: fields.tags ?? [],
        usage_restrictions: fields.usage_restrictions ?? [],
        benchmarks: (fields.benchmarks ?? []).map(b => ({ ...b, source: b.source ?? evidenceUrl })),
        pricing: (fields.pricing ?? []).map(p => ({ ...p, model: 'Usage' })),
        links: [...(fields.links ?? []), { label: EVIDENCE_LABEL, url: evidenceUrl }],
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

/** Comparable form: empty lists, nulls and undefined all read as "no value". */
export function comparable(value: unknown): string {
    return JSON.stringify(value ?? null, (_key, v) => (v === null || (Array.isArray(v) && v.length === 0) ? undefined : v)) ?? 'null';
}

export function changedFields(before: Model, after: Model): string[] {
    return COMPARED_FIELDS.filter(key => comparable(before[key]) !== comparable(after[key]));
}

export interface WriteOutcome {
    value: Record<string, unknown>;
    models: Model[];
}

export function enrichModel(models: Model[], args: unknown): WriteOutcome {
    const { id, fields, evidence_url } = parseArgs(EnrichInput, args);
    const index = models.findIndex(m => m.id === id);
    if (index === -1) throw new Error(`No model with id "${id}". Use search_models to find the id.`);
    const existing = models[index];

    const merged = mergeRecords(existing, agentRecord(existing, fields, evidence_url));
    // mergeRecords keeps identity fields from the existing record. A blank provider is a gap, not identity.
    if (!existing.provider && fields.provider && !existing.editedFields?.includes('provider')) {
        merged.provider = fields.provider;
    }
    const changed = changedFields(existing, merged).filter(field => field !== 'source' && field !== 'links');
    const kept = Object.keys(fields).filter(field => existing.editedFields?.includes(field));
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

export function addModel(models: Model[], args: unknown): WriteOutcome {
    const input = parseArgs(AddInput, args);
    const { name, evidence_url, ...fields } = input;
    const id = `${AGENT_SOURCE}-${slug(`${fields.provider ?? ''} ${name}`) || 'model'}`;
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
