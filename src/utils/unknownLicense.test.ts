/** "Not known" stays "not known" everywhere a licence is read: it is neither a yes nor a no to commercial use. */
import { describe, expect, it } from 'vitest';
import { LicenseSchema } from '../services/api/schemas';
import { licenseInfoFrom, commercialUseOf } from '../services/api/utils/license-utils';
import { model, server, skill } from '../services/mcp/agentFixtures.test-utils';
import { modelRow } from '../services/mcp/agentRows';
import { convertModelsToCSV } from '../services/validation';
import type { Model } from '../types';
import { restoreMCPServers, restoreSkills } from './entityMerge';
import { filterModels, FilterOptions } from './filterLogic';
import { parseCSV, riskScore } from './format';
import { toNormalizedModel } from './importNormalization';
import { mergeRecords } from './mergeLogic';
import { compileModelQuery } from './modelQuery';

const unknown = model({ id: 'unknown' }); // the fixture licence is "Unknown" with commercial_use false
const vague = model({ id: 'vague', license: licenseInfoFrom('Acme Terms') });
const yes = model({ id: 'yes', license: licenseInfoFrom('MIT') });
const no = model({ id: 'no', license: licenseInfoFrom('CC-BY-NC-4.0') });
const all = [unknown, vague, yes, no];
const options: FilterOptions = { query: '', domainPick: 'All', sortKey: 'name', minDownloads: 0, pageSize: null };

describe('a licence that is not known', () => {
    it('is left out of both commercial filters', () => {
        const ids = (commercialAllowed: boolean | null) => filterModels(all, { ...options, commercialAllowed }).map(m => m.id);
        expect(ids(true)).toEqual(['yes']);
        expect(ids(false)).toEqual(['no']);
        expect(ids(null)).toHaveLength(4);
        const oldClaim: Model = { ...unknown, license: { ...unknown.license, commercial_use: true } };
        expect(compileModelQuery('is:commercial')(oldClaim)).toBe(false);
    });

    it('is amber, not "no commercial rights"', () => {
        expect(riskScore(unknown)).toEqual({ level: 'Amber', reason: 'License not known' });
        expect(riskScore(vague).level).toBe('Amber');
        expect(riskScore(no).level).toBe('Red');
        expect(riskScore(yes).level).toBe('Green');
    });

    it('goes out as empty, not as "no"', () => {
        expect(modelRow(unknown).license).toMatchObject({ commercial_use: null });
        const rows = parseCSV(convertModelsToCSV([unknown, no]));
        expect(rows.map(r => (r as Record<string, string>).commercial_use)).toEqual(['', 'false']);
    });

    it('gets no commercial right from a missing value', () => {
        expect(LicenseSchema.parse({ name: 'Acme' }).commercial_use).toBe(false);
        const merged = mergeRecords(
            model({ license: { name: 'Acme' } as Model['license'] }),
            model({ license: { name: 'Acme' } as Model['license'] }),
        );
        expect(merged.license.commercial_use).toBe(false);
    });

    it('does not lend its notes to the licence that replaces it', () => {
        const merged = mergeRecords(vague, yes);
        expect(merged.license.name).toBe('MIT');
        expect(commercialUseOf(merged.license)).toBe(true);
    });
});

describe('a spreadsheet row with no commercial column', () => {
    const read = (license_name?: string) => toNormalizedModel({ name: 'M', license_name }, 0).license;

    it('takes the answer from the licence name, and claims nothing for a name it does not know', () => {
        expect(commercialUseOf(read('MIT'))).toBe(true);
        expect(commercialUseOf(read('CC-BY-NC-4.0'))).toBe(false);
        expect(commercialUseOf(read('Acme Terms'))).toBeNull();
        expect(commercialUseOf(read())).toBeNull();
    });
});

describe('stored MCP servers and skills', () => {
    it('are corrected when they load', () => {
        const claimed = { ...licenseInfoFrom('CC-BY-NC-4.0'), type: 'Custom' as const, commercial_use: true };
        expect(restoreMCPServers([server({ license: claimed })])[0].license?.commercial_use).toBe(false);
        const [plugin] = restoreSkills([skill({ source: 'cowork-plugins', license: licenseInfoFrom('MIT') })]);
        expect(commercialUseOf(plugin.license)).toBeNull();
    });
});
