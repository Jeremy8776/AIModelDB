/**
 * GitHub-specific helper for SPDX licence names
 */

import type { LicenseType } from './license-table';
import { determineType } from './license-utils';

/** Map SPDX license identifier to license type */
export function mapSpdxToType(spdx?: string | null): LicenseType {
    return determineType(spdx);
}
