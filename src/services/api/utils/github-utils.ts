/**
 * GitHub-specific utility functions for parsing repositories and SPDX licenses
 */

import type { LicenseType } from './license-table';
import { determineType } from './license-utils';

/**
 * Parse GitHub repository URL to extract owner and name
 */
export function parseGitHubRepo(url?: string | null): { owner: string; name: string } | null {
    if (!url) return null;
    try {
        const u = new URL(url);
        if (u.hostname !== 'github.com') return null;
        const [owner, name] = u.pathname.replace(/^\//, '').split('/');
        if (owner && name) return { owner, name };
    } catch { /* invalid URL — return null below */ }
    return null;
}

/** Map SPDX license identifier to license type */
export function mapSpdxToType(spdx?: string | null): LicenseType {
    return determineType(spdx);
}
