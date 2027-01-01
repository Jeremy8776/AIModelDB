/**
 * Reads a licence name, tag, SPDX expression or licence text against the licence table.
 *
 * "Unknown" is a real state. LicenseInfo needs a boolean for commercial use, so an unknown
 * licence stores false, and `commercialUseOf` returns null for it. Anything that shows or
 * scores commercial use must ask `commercialUseOf`, or it turns "we do not know" into a no.
 */

import type { LicenseInfo } from '../../../types';
import { LICENSE_TABLE, type LicenseRow, type LicenseType } from './license-table';

const TERMS_NOT_KNOWN = 'Terms not known to this app. Read the licence.';

/** Names that say nothing about the terms, as the sources write them. */
const NO_INFORMATION = /^(unknown|other|none|noassertion|n\/?a|open weights|see licen[cs]e.*)$/i;

export const UNKNOWN_LICENSE: LicenseInfo = {
    name: 'Unknown',
    type: 'Custom',
    commercial_use: false,
    attribution_required: false,
    share_alike: false,
    copyleft: false,
};

/** One spelling for look-ups: "Apache License, Version 2.0" and "license:apache-2.0" meet here. */
function lookupKey(raw: string): string {
    return raw.trim().toLowerCase()
        .replace(/^licen[cs]e:/, '')
        .replace(/[(),"']/g, ' ')
        .replace(/^\s*the\s+/, '')
        .trim()
        .replace(/[\s_]+/g, '-')
        .replace(/-licen[cs]e(?=-|$)/g, '')
        .replace(/-(version-|v)(?=\d)/g, '-')
        .replace(/-(only|or-later(-.*)?)$/, '')
        .replace(/(\d)\+$/, '$1');
}

const BY_KEY = new Map<string, string>();
for (const [id, row] of Object.entries(LICENSE_TABLE)) {
    for (const name of [id, ...(row.aliases || [])]) BY_KEY.set(lookupKey(name), id);
}

/** Says "not for commercial use" in words, whatever licence it is. Checked before any commercial rule. */
const NON_COMMERCIAL = /non-?\s?commercial|(^|[-\s])nc([-\s.]|$)|research[-\s]only|(^|[-\s])research[-\s]licen[cs]e/i;

interface Match { id: string | null; row: LicenseRow }

function match(raw?: string | null): Match | null {
    const text = (raw || '').trim();
    if (!text || NO_INFORMATION.test(text.replace(/^licen[cs]e:/i, '').trim())) return null;
    const id = BY_KEY.get(lookupKey(text));
    if (id) return { id, row: LICENSE_TABLE[id] };

    // SPDX "OR" (and the older "MIT/Apache-2.0") lets the user choose, so the freest known part
    // counts. With "AND" or "WITH" every part binds, so it stays unknown unless read by a person.
    if (/^https?:/i.test(text)) {
        const page = text.match(/^https?:\/\/(?:www\.)?(?:opensource|spdx)\.org\/licen[cs]es?\/([^/?#]+)/i);
        return page ? match(page[1].replace(/\.(html|php)$/i, '')) : null;
    }
    const choices = text.replace(/^\(|\)$/g, '').split(/\s+or\s+|\//i);
    if (choices.length > 1 && !/\s(and|with)\s/i.test(text)) {
        const known = choices.map(match).filter((m): m is Match => m !== null);
        return known.find(m => m.row.type === 'OSI') || known.find(m => m.row.commercial) || known[0] || null;
    }
    if (NON_COMMERCIAL.test(text)) return { id: null, row: { type: 'Non-Commercial', commercial: false, attribution: true } };
    return null;
}

/** The licence record for a name, tag or SPDX id. Unknown names are kept, with no commercial claim. */
export function licenseInfoFrom(raw?: string | null, url?: string | null): LicenseInfo {
    const name = normalizeLicenseName(raw);
    const found = match(raw);
    const link = url ? { url } : {};
    if (!found) {
        if (!name || NO_INFORMATION.test(name)) return { ...UNKNOWN_LICENSE, ...link };
        return { ...UNKNOWN_LICENSE, name, type: determineType(name), notes: TERMS_NOT_KNOWN, ...link };
    }
    const { row } = found;
    return {
        name: name || 'Unknown',
        type: row.type,
        commercial_use: row.commercial,
        attribution_required: row.attribution,
        share_alike: !!row.shareAlike,
        copyleft: !!row.copyleft,
        ...(row.notes ? { notes: row.notes } : {}),
        ...link,
    };
}

/** True when the licence has a name, also when this app does not know its terms. */
export const hasLicenseName = (license?: Partial<LicenseInfo> | null): boolean =>
    !!license?.name?.trim() && !NO_INFORMATION.test(license.name.trim());

export function isUnknownLicense(license?: Partial<LicenseInfo> | null): boolean {
    const name = (license?.name || '').trim();
    return !name || NO_INFORMATION.test(name) || license?.notes === TERMS_NOT_KNOWN;
}

/** Commercial use: allowed, not allowed, or null when the licence is not known. */
export function commercialUseOf(license?: LicenseInfo | null): boolean | null {
    return !license || isUnknownLicense(license) ? null : license.commercial_use;
}

/** Normalize license names to standard formats */
export function normalizeLicenseName(name?: string | null): string | undefined {
    if (!name) return undefined;
    const text = String(name).trim().replace(/^licen[cs]e:/i, '').trim();
    return BY_KEY.get(lookupKey(text)) || text || undefined;
}

/** Determine license type from license name */
export function determineType(license?: string | null): LicenseType {
    const found = match(license);
    if (found) return found.row.type;
    return /proprietary/i.test(license || '') ? 'Proprietary' : 'Custom';
}

/** True only when the licence is known and allows commercial use. */
export function determineCommercialUse(license?: string | null): boolean {
    return match(license)?.row.commercial ?? false;
}

/** Tags that can only mean a licence. "gemma" and "boost" are also model and library names. */
const LICENSE_TAG = /^(mit|apache-2\.0|bsd-[23]-clause|[al]?gpl-\d\.\d|mpl-2\.0|cc0-1\.0|cc-by(-[\w.]+)*|(creativeml-)?openrail(-m)?)$/i;

/** The licence named in a tag list: "license:apache-2.0", or a tag that is itself a licence id. */
export function inferLicenseFromTags(tags?: string[]): string | undefined {
    const list = (tags || []).map(String);
    const tag = list.find(t => /^licen[cs]e:/i.test(t)) || list.find(t => LICENSE_TAG.test(t));
    return normalizeLicenseName(tag);
}

/**
 * The SPDX id of a licence file, from the fixed wording of the licence. Returns null when the
 * text is not one we can name for certain, for example a licence with added conditions.
 */
export function identifyLicenseText(text: string): string | null {
    const flat = (text || '').replace(/\s+/g, ' ').trim();
    const has = (pattern: RegExp) => pattern.test(flat);
    const title = flat.slice(0, 400);

    if (has(/commons clause/i)) return null;
    if (/gnu affero general public license/i.test(title)) return 'AGPL-3.0';
    if (/gnu lesser general public license/i.test(title)) return /version 2\.1/i.test(title) ? 'LGPL-2.1' : 'LGPL-3.0';
    if (/gnu general public license/i.test(title)) return /version 2/i.test(title) ? 'GPL-2.0' : 'GPL-3.0';
    if (/mozilla public license,? version 2\.0/i.test(title)) return 'MPL-2.0';
    if (has(/this is free and unencumbered software released into the public domain/i)) return 'Unlicense';
    if (/cc0 1\.0 universal/i.test(title)) return 'CC0-1.0';
    const cc = title.match(/attribution(-noncommercial)?(-sharealike|-noderivatives)? 4\.0 international/i);
    if (cc) {
        const extra = (cc[2] || '').toLowerCase();
        return `CC-BY${cc[1] ? '-NC' : ''}${extra === '-sharealike' ? '-SA' : extra === '-noderivatives' ? '-ND' : ''}-4.0`;
    }

    if (has(NON_COMMERCIAL)) return null;
    if (has(/apache license,? version 2\.0/i)) return 'Apache-2.0';
    if (has(/permission is hereby granted, free of charge.{0,300}without restriction/i)) {
        return has(/the above copyright notice/i) ? 'MIT' : 'MIT-0';
    }
    if (has(/redistribution and use in source and binary forms/i)) {
        return has(/neither the name/i) ? 'BSD-3-Clause' : 'BSD-2-Clause';
    }
    if (has(/permission to use, copy, modify, and\/?(or)? distribute this software for any purpose/i)) {
        return has(/provided that the above copyright notice/i) ? 'ISC' : '0BSD';
    }
    return null;
}
