/**
 * Corrects licences that earlier versions stored wrongly. Pure, and safe to run on every load.
 *
 * - The plugin marketplaces do not state a licence, but every plugin was stored as Apache-2.0
 *   or MIT. Those claims go back to "Unknown".
 * - Every licence from the MCP sources was stored as fine for commercial use, whatever its name.
 *   A name the licence table knows gets the terms from the table.
 *
 * A licence the user edited is never touched.
 */

import type { LicenseInfo } from '../../../types';
import { isUnknownLicense, licenseInfoFrom, UNKNOWN_LICENSE } from './license-utils';

interface LicensedRecord {
    source?: string;
    license?: LicenseInfo;
    editedFields?: string[];
}

/** What each marketplace fetcher used to write on every plugin. */
const INVENTED = new Map([
    ['claude-plugins-official', 'Apache-2.0'],
    ['cowork-plugins', 'MIT'],
]);

const isInvented = ({ source, license }: LicensedRecord): boolean =>
    !!source && !!license && INVENTED.get(source) === license.name && !license.url;

export function repairLicense<T extends LicensedRecord>(record: T): T {
    const { license } = record;
    if (!license?.name || record.editedFields?.includes('license')) return record;
    if (isInvented(record)) return { ...record, license: UNKNOWN_LICENSE };

    const known = licenseInfoFrom(license.name);
    if (isUnknownLicense(known)) return record;
    const same = known.type === license.type && known.commercial_use === license.commercial_use
        && known.copyleft === license.copyleft && known.share_alike === license.share_alike
        && known.attribution_required === license.attribution_required;
    return same ? record : { ...record, license: { ...known, ...(license.url ? { url: license.url } : {}), ...(license.notes ? { notes: license.notes } : {}) } };
}
