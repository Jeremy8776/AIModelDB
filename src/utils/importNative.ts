/**
 * Validation for records in the app's own shape (Model, MCPServer, Skill), as
 * written by "Export". This is what makes an export restore without loss.
 *
 * Imported text is untrusted, so nothing is passed through as is:
 * - known fields only, each one checked against its type. A bad optional field is
 *   dropped; the rest of the record survives;
 * - URLs with a script, data or file scheme are dropped;
 * - `__proto__`, `constructor` and `prototype` keys are dropped;
 * - text and list sizes are capped well above anything the app writes.
 *
 * Invariants: a record's own `editedFields` are kept and none are added, so an
 * import never locks a field the user did not edit. Sanitising twice gives the
 * same record (the preview and the merge both do it).
 */
import { z } from 'zod';
import { DOMAINS, Hosting, LicenseInfo, MCPServer, Model, Pricing, Skill } from '../types';
import { MCPServerSchema, SkillSchema } from '../services/api/schemas';
import { mapDomain } from './format';
import { isUnsafeObjectKey, sanitizeMeta } from './sourceHelpers';
import { isObject } from './typeGuards';

const MAX_SHORT = 2_000;
const MAX_LONG = 100_000;
const MAX_ITEMS = 5_000;

const WEB_SCHEMES = ['http', 'https'];
export const REPO_SCHEMES = [...WEB_SCHEMES, 'git', 'ssh', 'git+http', 'git+https', 'git+ssh'];
const REMOTE_SCHEMES = [...WEB_SCHEMES, 'ws', 'wss'];

/**
 * The URL when it cannot run or read anything locally, else undefined. Text with
 * no scheme ("example.com/model") is harmless, because every link the app opens
 * must be http(s), so it is kept.
 */
export function safeImportUrl(value: unknown, schemes: string[] = WEB_SCHEMES): string | undefined {
    if (typeof value !== 'string') return undefined;
    const url = value.trim();
    if (!url || url.length > MAX_SHORT) return undefined;
    // Browsers ignore white space and control characters inside a scheme.
    // eslint-disable-next-line no-control-regex
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.replace(/[\u0000-\u0020]/g, ''))?.[1].toLowerCase();
    return scheme && !schemes.includes(scheme) ? undefined : url;
}

const shortText = z.string().transform(value => value.slice(0, MAX_SHORT));
const longText = z.string().transform(value => value.slice(0, MAX_LONG));
const identity = z.string().max(MAX_SHORT).refine(value => value.trim() !== '');
const webUrl = z.string().refine(value => safeImportUrl(value) !== undefined).transform(value => value.trim());
const imageUrl = webUrl.refine(value => /^https?:\/\//i.test(value));

/** Optional field: kept when valid (null included), dropped when not. */
const soft = <T extends z.ZodType>(schema: T) => schema.nullable().optional().catch(undefined);
/** Optional list or object: like `soft`, but the Model type has no null for these. */
const softPart = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

/** List that drops its bad items rather than failing as a whole. */
const listOf = <T extends z.ZodType>(item: T) => z.array(z.unknown()).transform(items =>
    items.slice(0, MAX_ITEMS).flatMap(entry => {
        const result = item.safeParse(entry);
        return result.success ? [result.data] : [];
    }));

/** Key/value map without prototype keys, dropping entries of the wrong type. */
const mapOf = <T extends z.ZodType>(item: T) => z.custom<Record<string, unknown>>(isObject).transform(value => {
    const out: Record<string, z.output<T>> = {};
    for (const [key, entry] of Object.entries(value).slice(0, MAX_ITEMS)) {
        if (isUnsafeObjectKey(key)) continue;
        const result = item.safeParse(entry);
        if (result.success) out[key] = result.data;
    }
    return out;
});

const flag = z.boolean().catch(false);

const licenseShape = z.object({
    name: shortText,
    url: soft(webUrl),
    type: z.enum(['OSI', 'Copyleft', 'Non-Commercial', 'Custom', 'Proprietary']).catch('Custom'),
    commercial_use: softPart(z.boolean()),
    attribution_required: flag,
    share_alike: flag,
    copyleft: flag,
    notes: soft(longText),
}).transform((license): LicenseInfo => ({
    ...license,
    // Not stated: open licences allow it, anything else reads as the safest case.
    commercial_use: license.commercial_use ?? (license.type === 'OSI' || license.type === 'Copyleft'),
}));

const hostingShape = z.object({
    weights_available: flag,
    api_available: flag,
    on_premise_friendly: flag,
    providers: softPart(listOf(shortText)),
}) satisfies z.ZodType<Hosting>;

const pricingList = listOf(z.object({
    model: soft(shortText),
    unit: soft(shortText),
    input: soft(z.number()),
    output: soft(z.number()),
    flat: soft(z.number()),
    currency: soft(shortText),
    notes: soft(longText),
    url: soft(webUrl),
    cacheRead: soft(z.number()),
    cacheWrite: soft(z.number()),
    source: soft(shortText),
    checkedAt: soft(shortText),
    byMaker: softPart(z.boolean()),
} satisfies Record<keyof Pricing, z.ZodType>));

// `satisfies` makes the build fail when a field is added to Model but not here,
// because that field would be lost on re-import.
const modelShape = {
    id: identity,
    name: identity,
    description: soft(longText),
    provider: soft(shortText),
    domain: z.unknown().transform(value => DOMAINS.find(domain => domain === value) ?? mapDomain(value)),
    source: identity.catch('Import'),
    url: soft(webUrl),
    repo: soft(z.string().refine(value => safeImportUrl(value, REPO_SCHEMES) !== undefined)),
    license: licenseShape,
    pricing: softPart(pricingList),
    updated_at: soft(shortText),
    release_date: soft(shortText),
    tags: softPart(listOf(shortText)),
    parameters: soft(shortText),
    context_window: soft(shortText),
    max_output: soft(z.number()),
    knowledge_cutoff: soft(shortText),
    retirements: softPart(listOf(z.object({
        host: shortText,
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
        url: soft(webUrl),
    }))),
    indemnity: softPart(z.enum(['None', 'VendorProgram', 'EnterpriseOnly', 'Unknown'])),
    data_provenance: soft(longText),
    usage_restrictions: softPart(listOf(longText)),
    hosting: hostingShape,
    downloads: soft(z.number()),
    benchmarks: softPart(listOf(z.object({
        name: shortText,
        score: softPart(z.union([z.number(), shortText])),
        unit: softPart(shortText),
        source: softPart(shortText),
    }))),
    analytics: softPart(mapOf(z.union([z.number(), shortText]))),
    isFavorite: softPart(z.boolean()),
    mergedIds: softPart(listOf(shortText)),
    isNSFWFlagged: softPart(z.boolean()),
    nsfwOverride: softPart(z.enum(['flagged', 'safe'])),
    flaggedImageUrls: softPart(listOf(imageUrl)),
    editedFields: softPart(listOf(shortText.refine(field => !isUnsafeObjectKey(field)))),
    images: softPart(listOf(imageUrl)),
    links: softPart(listOf(z.object({ label: shortText, url: webUrl }))),
    source_stats: softPart(mapOf(z.object({
        downloads: softPart(z.number()),
        updated_at: softPart(shortText),
    }))),
} satisfies Record<keyof Model, z.ZodType>;

const NativeModelSchema = z.object(modelShape);

/** Remove keys whose value is undefined, at every level, so a restored record equals the exported one. */
function withoutUndefined<T>(value: T): T {
    if (Array.isArray(value)) return value.map(withoutUndefined) as T;
    if (!isObject(value)) return value;
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, withoutUndefined(v)])) as T;
}

/** True for a record in the app's own Model shape: spreadsheets have flat licence and hosting columns. */
export function isNativeModel(record: unknown): boolean {
    return isObject(record)
        && identity.safeParse(record.id).success
        && identity.safeParse(record.name).success
        && isObject(record.license) && typeof record.license.name === 'string'
        && isObject(record.hosting);
}

/** The validated model, or null when the record is not in the app's own shape. */
export function sanitizeNativeModel(record: unknown): Model | null {
    if (!isNativeModel(record)) return null;
    const result = NativeModelSchema.safeParse(record);
    return result.success ? withoutUndefined(result.data) as Model : null;
}

/** Pricing entries from an untrusted record, each one validated. */
export function sanitizePricingList(value: unknown[]): NonNullable<Model['pricing']> {
    return withoutUndefined(pricingList.parse(value));
}

// ---------------------------------------------------------------------------
// MCP servers and skills. The store validates both with the shared schemas, so
// the same schemas decide here and the preview counts match what is saved.
// ---------------------------------------------------------------------------

/** Free-form JSON (runtime arguments) without prototype keys. */
function withoutUnsafeKeys(value: unknown, depth = 10): unknown {
    if (Array.isArray(value)) return depth > 0 ? value.slice(0, MAX_ITEMS).map(item => withoutUnsafeKeys(item, depth - 1)) : [];
    if (!isObject(value)) return value;
    if (depth <= 0) return {};
    return Object.fromEntries(Object.entries(value)
        .filter(([key]) => !isUnsafeObjectKey(key))
        .map(([key, item]) => [key, withoutUnsafeKeys(item, depth - 1)]));
}

/** The shared licence schema has no null for url and notes, so an exported null means "not set". */
function licenseInput(license: unknown): unknown {
    if (!isObject(license)) return undefined;
    return Object.fromEntries(Object.entries(license).filter(([, value]) => value !== null));
}

function cleanLicense(license: LicenseInfo | undefined): LicenseInfo | undefined {
    return license && { ...license, url: safeImportUrl(license.url), notes: license.notes?.slice(0, MAX_LONG) };
}

/** Parts both entity types share: identity, caps, licence link, meta and edited fields. */
function cleanEntity<T extends MCPServer | Skill>(record: T): T {
    return {
        ...record,
        description: record.description?.slice(0, MAX_LONG) ?? record.description,
        tags: record.tags?.slice(0, MAX_ITEMS),
        license: cleanLicense(record.license),
        editedFields: record.editedFields?.filter(field => !isUnsafeObjectKey(field)),
        _meta: sanitizeMeta(record._meta),
    };
}

const hasIdentity = (record: { id: string; name: string }) =>
    identity.safeParse(record.id).success && identity.safeParse(record.name).success;

/** The validated MCP server, or null when required fields are missing or wrong. */
export function sanitizeMcpServer(record: unknown): MCPServer | null {
    if (!isObject(record)) return null;
    const result = MCPServerSchema.safeParse({ ...record, source: record.source || 'Import', license: licenseInput(record.license) });
    if (!result.success || !hasIdentity(result.data)) return null;
    const server = cleanEntity(result.data as MCPServer);
    const repositoryUrl = safeImportUrl(server.repository?.url, REPO_SCHEMES);
    return withoutUndefined({
        ...server,
        websiteUrl: server.websiteUrl == null ? server.websiteUrl : safeImportUrl(server.websiteUrl) ?? null,
        repository: server.repository == null || repositoryUrl ? server.repository : null,
        remotes: server.remotes?.filter(remote => !remote.url || safeImportUrl(remote.url, REMOTE_SCHEMES)),
        packages: server.packages?.slice(0, MAX_ITEMS).map(pkg => (pkg.runtimeArguments
            ? { ...pkg, runtimeArguments: withoutUnsafeKeys(pkg.runtimeArguments) as unknown[] }
            : pkg)),
    });
}

/** The validated skill, or null when required fields are missing or wrong. */
export function sanitizeSkill(record: unknown): Skill | null {
    if (!isObject(record)) return null;
    const result = SkillSchema.safeParse({ ...record, source: record.source || 'Import', license: licenseInput(record.license) });
    if (!result.success || !hasIdentity(result.data)) return null;
    return withoutUndefined(cleanEntity(result.data as Skill));
}
