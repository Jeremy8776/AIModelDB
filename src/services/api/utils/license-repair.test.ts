import { describe, expect, it } from 'vitest';
import { repairLicense } from './license-repair';
import { commercialUseOf, licenseInfoFrom } from './license-utils';

const old = (name: string) => ({ name, type: 'Custom' as const, commercial_use: true, attribution_required: false, share_alike: false, copyleft: false });

describe('repairLicense', () => {
    it('takes back the licence every marketplace plugin used to get', () => {
        const plugin = { source: 'cowork-plugins', license: { ...licenseInfoFrom('MIT') } };
        expect(commercialUseOf(repairLicense(plugin).license)).toBeNull();
        expect(repairLicense({ source: 'claude-plugins-official', license: licenseInfoFrom('Apache-2.0') }).license.name).toBe('Unknown');
    });

    it('keeps a licence read from a file, edited by the user, or from another source', () => {
        for (const record of [
            { source: 'cowork-plugins', license: licenseInfoFrom('MIT', 'https://github.com/a/b/blob/HEAD/LICENSE') },
            { source: 'cowork-plugins', license: licenseInfoFrom('MIT'), editedFields: ['license'] },
            { source: 'cowork-plugins, github-skills', license: licenseInfoFrom('MIT') },
            { source: 'npm', license: old('Acme Terms') },
        ]) expect(repairLicense(record)).toBe(record);
    });

    it('corrects terms stored as "fine for commercial use" whatever the name, once', () => {
        const fixed = repairLicense({ source: 'npm', license: old('CC-BY-NC-4.0') });
        expect(fixed.license).toMatchObject({ type: 'Non-Commercial', commercial_use: false });
        expect(repairLicense(fixed)).toBe(fixed);
        expect(repairLicense({ source: 'glama', license: old('GPL-3.0') }).license.copyleft).toBe(true);
    });
});
