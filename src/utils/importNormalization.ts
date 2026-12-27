/**
 * Turns one imported record into a Model.
 *
 * A record in the app's own shape (JSON export) goes through `sanitizeNativeModel`
 * and comes back unchanged. Anything else is read as a spreadsheet row with loose
 * column names; its filled-in columns are listed in `editedFields`, so a later
 * sync does not overwrite data the user curated.
 */
import { licenseInfoFrom } from "../services/api/utils/license-utils";
import { LicenseInfo, Model, Pricing } from "../types";
import { mapDomain, cleanModelDescription, pick } from "./format";
import { REPO_SCHEMES, safeImportUrl, sanitizeNativeModel, sanitizePricingList } from "./importNative";
import { isUnsafeObjectKey } from "./sourceHelpers";
import { isObject } from "./typeGuards";

type Row = Record<string, unknown>;

const NAME_COLUMNS = ["name", "model", "Model Name", "Model", "Name"];

/** The record's name from any known column, or undefined when it has none. */
export function recordName(row: Row): string | undefined {
    const value = pick(row, NAME_COLUMNS);
    return value === undefined ? undefined : String(value).trim();
}

/** Tags from a list or from text split on ";" (the app's own CSV) or ",". */
export function splitTags(value: unknown): string[] {
    if (Array.isArray(value)) return value.map(String);
    if (typeof value !== 'string') return [];
    return value.split(/[;,]/).map(tag => tag.trim()).filter(Boolean);
}

/** Yes/no from a cell. The negative forms go first: "not allowed" ends in "allowed". */
function parseYesNo(value: unknown): boolean | undefined {
    const s = String(value ?? '').trim().toLowerCase();
    if (!s) return undefined;
    if (/(^|\b)(no|false|not allowed|disallow(ed)?|non-?commercial|nc|0)$/.test(s)) return false;
    if (/(^|\b)(yes|true|allowed|y|1)$/.test(s)) return true;
    return undefined;
}

const LICENSE_TYPES: readonly LicenseInfo['type'][] = ['OSI', 'Copyleft', 'Non-Commercial', 'Custom', 'Proprietary'];

function mapLicenseType(name: string): LicenseInfo['type'] {
    const s = name.toLowerCase();
    if (!s) return 'Custom';
    if (/(gpl|agpl|lgpl)/.test(s)) return 'Copyleft';
    if (/(apache|mit|bsd|mpl)/.test(s)) return 'OSI';
    if (/(non\s*-?commercial|nc)/.test(s)) return 'Non-Commercial';
    if (/proprietary/.test(s)) return 'Proprietary';
    return 'Custom';
}

/** One price as `exportService` writes it: "model:unit:input/output:flat USD". */
const EXPORTED_PRICE = /^(.*):([^:]*):(-?[\d.e+-]*)\/(-?[\d.e+-]*):(-?[\d.e+-]*)(?: ([A-Za-z]{3,10}))?$/;

function parseExportedPricing(text: string): Pricing[] | undefined {
    const amount = (value: string) => (value === '' || Number.isNaN(Number(value)) ? null : Number(value));
    const prices: Pricing[] = [];
    for (const part of text.split(' | ')) {
        const match = EXPORTED_PRICE.exec(part.trim());
        if (!match) return undefined;
        const [, model, unit, input, output, flat, currency] = match;
        prices.push({ model: model || null, unit: unit || null, input: amount(input), output: amount(output), flat: amount(flat), currency: currency ?? null });
    }
    return prices;
}

function parsePricing(raw: unknown): Pricing[] | undefined {
    const s = String(raw || '').trim();
    if (!s) return undefined;
    const exported = parseExportedPricing(s);
    if (exported) return exported;
    if (/^free(\b|\s|\()/i.test(s)) {
        return [{ model: 'Usage', unit: 'usage', flat: 0, currency: 'USD', notes: s }];
    }
    const m1 = s.match(/\$([0-9]+(?:\.[0-9]+)?)\s*per\s*([a-zA-Z\- ]+)/i);
    if (m1) {
        return [{ model: 'Usage', unit: m1[2].trim().toLowerCase(), input: Number(m1[1]), currency: 'USD' }];
    }
    return [{ model: 'Usage', unit: 'usage', notes: s }];
}

/** YYYY-MM-DD from an Excel serial number or date text, or null. */
function parseSheetDate(value: unknown): string | null {
    if (value == null || value === '') return null;
    if (typeof value === 'number' && value > 30000 && value < 100000) {
        const epoch = new Date(Date.UTC(1899, 11, 30));
        return new Date(epoch.getTime() + value * 86400000).toISOString().slice(0, 10);
    }
    const str = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const d = new Date(str);
    if (Number.isNaN(d.getTime())) return null;
    // ISO text is UTC. "7 June 2025" is read as local midnight, which in UTC is the day before east of London.
    if (/^\d{4}(-|$)/.test(str)) return d.toISOString().slice(0, 10);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

function parseCount(value: unknown): number | undefined {
    if (value == null || value === '') return undefined;
    const count = Number(String(value).replace(/[,\s]/g, ''));
    return Number.isFinite(count) && count >= 0 ? count : undefined;
}

export function toNormalizedModel(record: unknown, idx: number, sheetName?: string): Model {
    const native = sanitizeNativeModel(record);
    if (native) return native;

    const m: Row = isObject(record) ? record : {};
    const hasAny = (...keys: string[]) => keys.some(key => m[key] !== undefined && m[key] !== null && m[key] !== '');
    const text = (value: unknown) => (value ? String(value) : null);

    const id = String(m.id || m.uniqueId || `${m.source || 'import'}-${recordName(m) || idx}`);
    const name = recordName(m) || id;
    const sheet = m.__sheetName ? String(m.__sheetName) : sheetName;
    // A nested licence without hosting data is not the app's own shape, but its facts are still usable.
    const nested: Row = isObject(m.license) ? m.license : {};
    const licenseName = String(m.license_name || nested.name || (isObject(m.license) ? '' : m.license) || pick(m, ["License Name", "License"]) || 'Unknown');
    const licenseType = LICENSE_TYPES.find(type => type === (m.license_type ?? nested.type));
    const nestedHosting: Row = isObject(m.hosting) ? m.hosting : {};
    const yes = (key: string, fallback: boolean) => parseYesNo(m[key] ?? nested[key] ?? nestedHosting[key]) ?? fallback;
    const commercial = parseYesNo(m.commercial ?? nested.commercial_use ?? pick(m, ["Commercial Use", "Commercial"]));
    // With no answer in the row the licence name decides; a name the table does not know claims nothing.
    const known = licenseInfoFrom(licenseName);
    const license: LicenseInfo = {
        name: licenseName,
        type: licenseType ?? mapLicenseType(licenseName),
        commercial_use: commercial ?? known.commercial_use,
        attribution_required: yes('attribution_required', false),
        share_alike: yes('share_alike', false),
        copyleft: yes('copyleft', false),
        ...(commercial === undefined && known.notes ? { notes: known.notes } : {}),
    };

    const modelOut: Model = {
        id,
        name,
        provider: text(m.provider || pick(m, ["Company/Developer", "Company", "Developer", "Author", "Provider", "Org"])),
        domain: mapDomain(m.domain || m['Model Type'] || m.Type, sheet),
        source: String(m.source || 'Import'),
        url: safeImportUrl(text(m.url || m.homepage || pick(m, ["Repository/URL", "URL", "Homepage", "Website", "Link"]))) ?? null,
        repo: safeImportUrl(text(m.repo || pick(m, ["Repository", "Repo", "GitHub", "Git"])), REPO_SCHEMES) ?? null,
        license,
        hosting: {
            weights_available: yes('weights_available', true),
            api_available: yes('api_available', true),
            on_premise_friendly: yes('on_premise_friendly', true),
        },
        tags: splitTags(m.tags),
        parameters: text(m.parameters || m.Params || m.Size),
        context_window: text(m.context_window || m['Context Window']),
    };

    const released = parseSheetDate(m.release_date || m.Released || m['Release Date'] || m.Date);
    const updated = parseSheetDate(m.updated_at || m.Updated);
    const downloads = parseCount(m.downloads ?? m.Downloads);
    const priceRaw = m.pricing || m.price || m.Pricing || m.Cost;
    const pricing = Array.isArray(m.pricing) ? sanitizePricingList(m.pricing) : parsePricing(priceRaw);
    if (released) modelOut.release_date = released;
    if (updated) modelOut.updated_at = updated;
    if (downloads !== undefined) modelOut.downloads = downloads;
    if (pricing) modelOut.pricing = pricing;
    if (m.description) modelOut.description = cleanModelDescription(String(m.description));

    const editedFields = new Set<string>(Array.isArray(m.editedFields) ? m.editedFields.map(String).filter(field => !isUnsafeObjectKey(field)) : []);
    if (hasAny('description')) editedFields.add('description');
    if (hasAny('parameters', 'Params', 'Size')) editedFields.add('parameters');
    if (hasAny('context_window', 'Context Window')) editedFields.add('context_window');
    if (hasAny('license_name', 'license', 'License Name', 'License', 'commercial', 'Commercial Use', 'Commercial', 'attribution_required', 'share_alike', 'copyleft')) editedFields.add('license');
    if (hasAny('tags')) editedFields.add('tags');
    if (hasAny('pricing', 'price', 'Pricing', 'Cost')) editedFields.add('pricing');
    if (hasAny('url', 'homepage', 'Repository/URL', 'URL', 'Homepage', 'Website', 'Link')) editedFields.add('url');
    if (hasAny('repo', 'Repository', 'Repo', 'GitHub', 'Git')) editedFields.add('repo');
    if (hasAny('provider', 'Company/Developer', 'Company', 'Developer', 'Author', 'Provider', 'Org')) editedFields.add('provider');
    if (hasAny('release_date', 'Released', 'Release Date', 'Date')) editedFields.add('release_date');
    if (editedFields.size > 0) modelOut.editedFields = Array.from(editedFields);

    return modelOut;
}
