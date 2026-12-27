/**
 * The form state of "Add model", and the record it becomes.
 *
 * A field the user left alone claims nothing: an unknown licence gives no
 * rights, and an empty download count is unknown, not 0.
 */
import { licenseInfoFrom, UNKNOWN_LICENSE } from '../../services/api/utils/license-utils';
import type { Domain, Hosting, LicenseInfo, Model } from '../../types';
import { cleanId } from '../../utils/format';

export interface NewModelDraft {
    name: string;
    provider: string;
    domain: Domain;
    parameters: string;
    url: string;
    repo: string;
    license: LicenseInfo;
    /** The user set the licence terms, so a new licence name must not change them. */
    termsSetByUser: boolean;
    hosting: Hosting;
    updated_at: string;
    release_date: string;
    context_window: string;
    downloads: number | null;
    tags: string[];
}

export function emptyDraft(now = new Date()): NewModelDraft {
    return {
        name: '',
        provider: '',
        domain: 'LLM',
        parameters: '',
        url: '',
        repo: '',
        license: { ...UNKNOWN_LICENSE, name: '' },
        termsSetByUser: false,
        hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
        updated_at: now.toISOString().split('T')[0],
        release_date: '',
        context_window: '',
        downloads: null,
        tags: [],
    };
}

/** A known licence name ("MIT") also fills in its terms, until the user sets them by hand. */
export function withLicenseName(draft: NewModelDraft, name: string): NewModelDraft {
    const license = draft.termsSetByUser ? { ...draft.license, name } : { ...licenseInfoFrom(name), name };
    return { ...draft, license };
}

export function withLicenseTerms(draft: NewModelDraft, terms: Partial<LicenseInfo>): NewModelDraft {
    // The note says the terms are not known. The user has just given them.
    return { ...draft, termsSetByUser: true, license: { ...draft.license, ...terms, notes: undefined } };
}

export function draftToModel(draft: NewModelDraft, now = Date.now()): Model {
    const name = draft.name.trim() || `Model ${now}`;
    return {
        id: cleanId(name),
        name,
        provider: draft.provider || null,
        domain: draft.domain,
        source: 'Manual',
        url: draft.url || null,
        repo: draft.repo || null,
        license: { ...draft.license, name: draft.license.name.trim() || UNKNOWN_LICENSE.name },
        pricing: [],
        updated_at: draft.updated_at || new Date(now).toISOString(),
        release_date: draft.release_date || null,
        tags: draft.tags,
        parameters: draft.parameters || null,
        context_window: draft.context_window || null,
        indemnity: 'None',
        data_provenance: null,
        usage_restrictions: [],
        hosting: draft.hosting,
        downloads: draft.downloads,
    };
}
