/**
 * Merges one validated CSV row into one record. This is the only way an AI answer reaches
 * the database, so every rule about what it may change is here.
 *
 *  - Only blank fields are filled. A value that exists is never replaced or removed.
 *  - Fields the user edited by hand (`editedFields`) are left alone, also when blank.
 *  - Only fields listed below can change. Images, links, benchmarks, analytics, hosting,
 *    restrictions, user flags and further prices are not in the CSV and stay as they are.
 *    Downloads are in the CSV for context, but a guessed count is worse than none.
 *  - The row is untrusted: a value that is not valid for its field is ignored.
 *
 * Pass the record as it is now, not a copy taken when the run started.
 */
import { DOMAINS, Domain, Model, Pricing } from "../types";
import type { ValidationUpdateEvent } from "../types/validation";
import { isUnknownLicense, licenseInfoFrom } from "./api/utils/license-utils";
import { isHttpUrl } from "../utils/external-links";
import type { ValidationRow } from "./validation";

export interface AppliedValidation {
    /** The same object when nothing changed. */
    model: Model;
    changes: ValidationUpdateEvent[];
}

const BLANK = /^(|-+|unknown|n\/?a|none|null|undefined|tbd|not (specified|available|disclosed|applicable))$/i;
const isBlank = (value: unknown) => value == null || (typeof value === 'string' && BLANK.test(value.trim()));

const MAX_TAGS = 15;
const MAX_TAG_CHARS = 40;

/** Text without control characters, or undefined when blank or too long to be this field. */
function text(value: string | undefined, maxChars: number): string | undefined {
    // eslint-disable-next-line no-control-regex
    const clean = (value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
    return isBlank(clean) || clean.length > maxChars ? undefined : clean;
}

/** A size such as "7B" or "128k": short, and it has a digit. */
function size(value: string | undefined): string | undefined {
    const clean = text(value, 40);
    return clean && /\d/.test(clean) ? clean : undefined;
}

function url(value: string | undefined): string | undefined {
    const clean = text(value, 2_000);
    return clean && isHttpUrl(clean) ? clean : undefined;
}

/** A real calendar day, YYYY-MM-DD, not in the future. */
export function pastIsoDate(value: string | undefined, now = new Date()): string | undefined {
    const day = value?.trim().match(/^(\d{4}-\d{2}-\d{2})(T.*)?$/)?.[1];
    if (!day) return undefined;
    const date = new Date(`${day}T00:00:00Z`);
    const real = !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
    return real && day >= '1950' && date.getTime() <= now.getTime() ? day : undefined;
}

function amount(value: string | undefined): number | undefined {
    const clean = (value ?? '').trim().replace(/^\$/, '');
    return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : undefined;
}

function tags(value: string | undefined): string[] | undefined {
    const list = (value ?? '').split(';').map(tag => text(tag, MAX_TAG_CHARS)).filter((tag): tag is string => !!tag);
    return list.length ? [...new Set(list)].slice(0, MAX_TAGS) : undefined;
}

/** Fills the first price entry when no entry has an amount yet. Its notes and link are kept. */
function pricing(current: Pricing[] | undefined, row: ValidationRow): Pricing[] | undefined {
    const priced = (current ?? []).some(p => p.flat != null || p.input != null || p.output != null);
    const amounts = { flat: amount(row.pricing_flat), input: amount(row.pricing_input), output: amount(row.pricing_output) };
    if (priced || Object.values(amounts).every(value => value === undefined)) return undefined;
    const [first, ...rest] = current ?? [];
    const currency = row.pricing_currency?.trim().toUpperCase();
    return [{
        ...first,
        flat: amounts.flat ?? null,
        input: amounts.input ?? null,
        output: amounts.output ?? null,
        currency: first?.currency || (/^[A-Z]{3}$/.test(currency ?? '') ? currency : null),
        unit: first?.unit || text(row.pricing_unit, 40) || null,
        notes: first?.notes || text(row.pricing_notes, 300) || null,
    }, ...rest];
}

export function applyValidation(current: Model, validated: ValidationRow): AppliedValidation {
    const edited = new Set(current.editedFields ?? []);
    const filled: Partial<Model> = {};
    const fill = <K extends keyof Model>(field: K, blank: boolean, value: Model[K] | undefined) => {
        if (blank && value !== undefined && !edited.has(field)) filled[field] = value;
    };

    fill('provider', isBlank(current.provider), text(validated.provider, 120));
    fill('domain', isBlank(current.domain), DOMAINS.find((domain): domain is Domain => domain === validated.domain?.trim()));
    fill('url', isBlank(current.url), url(validated.url));
    fill('repo', isBlank(current.repo), url(validated.repo));
    fill('description', isBlank(current.description), text(validated.description, 2_000));
    fill('parameters', isBlank(current.parameters), size(validated.parameters));
    fill('context_window', isBlank(current.context_window), size(validated.context_window));
    fill('release_date', isBlank(current.release_date), pastIsoDate(validated.release_date));
    fill('updated_at', isBlank(current.updated_at), pastIsoDate(validated.updated_at));
    fill('data_provenance', isBlank(current.data_provenance), text(validated.data_provenance, 500));
    fill('indemnity', isBlank(current.indemnity),
        (['VendorProgram', 'EnterpriseOnly'] as const).find(value => value === validated.indemnity?.trim()));
    fill('tags', !current.tags?.length, tags(validated.tags));
    fill('pricing', true, pricing(current.pricing, validated));

    // An unknown licence stores placeholder terms, so they go together with the name. The terms
    // come from the app's own licence table: the reply's word on commercial use is not enough.
    const licenseName = text(validated.license_name, 120);
    if (licenseName && !isUnknownLicense({ name: licenseName })) {
        const { url: link, notes } = current.license ?? {};
        fill('license', isUnknownLicense({ name: current.license?.name }), {
            ...licenseInfoFrom(licenseName),
            ...(link ? { url: link } : {}),
            ...(notes ? { notes } : {}),
        });
    }

    const fields = Object.keys(filled) as (keyof Model)[];
    if (fields.length === 0) return { model: current, changes: [] };
    return {
        model: { ...current, ...filled },
        changes: fields.map(field => ({
            modelId: current.id,
            modelName: current.name || current.id,
            field,
            oldValue: field === 'license' ? current.license?.name : current[field],
            newValue: field === 'license' ? filled.license?.name : filled[field],
        })),
    };
}
