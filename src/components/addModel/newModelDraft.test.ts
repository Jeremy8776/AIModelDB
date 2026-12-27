import { describe, expect, it } from 'vitest';
import { commercialUseOf } from '../../services/api/utils/license-utils';
import { draftToModel, emptyDraft, withLicenseName, withLicenseTerms } from './newModelDraft';

describe('newModelDraft', () => {
    it('claims nothing that the user did not enter', () => {
        const model = draftToModel({ ...emptyDraft(), name: ' Alpha ' });
        expect(model).toMatchObject({ id: 'Alpha', name: 'Alpha', downloads: null, license: { name: 'Unknown', commercial_use: false } });
        expect(commercialUseOf(model.license)).toBeNull();
    });

    it('fills in the terms of a known licence and keeps the text as typed', () => {
        const { license } = withLicenseName(emptyDraft(), 'MIT ');
        expect(license).toMatchObject({ name: 'MIT ', type: 'OSI', commercial_use: true });
    });

    it('terms set by the user count, and a later change of the name keeps them', () => {
        let draft = withLicenseName(emptyDraft(), 'House licence');
        expect(commercialUseOf(draft.license)).toBeNull();
        draft = withLicenseTerms(draft, { commercial_use: true });
        expect(commercialUseOf(draft.license)).toBe(true);
        expect(withLicenseName(draft, 'House licence 2').license.commercial_use).toBe(true);
    });
});
