import { describe, expect, it } from 'vitest';
import {
    commercialUseOf, determineCommercialUse, determineType, identifyLicenseText,
    inferLicenseFromTags, isUnknownLicense, licenseInfoFrom, normalizeLicenseName, UNKNOWN_LICENSE,
} from './license-utils';
import { mapSpdxToType } from './github-utils';

describe('licence table look-ups', () => {
    it.each([
        ['apache-2.0', 'Apache-2.0'],
        ['Apache License, Version 2.0', 'Apache-2.0'],
        ['Apache Software License', 'Apache-2.0'],
        ['license:mit', 'MIT'],
        ['The MIT License', 'MIT'],
        ['BSD 3-Clause "New" or "Revised" License', 'BSD-3-Clause'],
        ['GNU General Public License v3.0', 'GPL-3.0'],
        ['GNU General Public License v3 or later (GPLv3+)', 'GPL-3.0'],
        ['AGPL-3.0-or-later', 'AGPL-3.0'],
        ['cc-by-nc-4.0', 'CC-BY-NC-4.0'],
        ['llama3.1', 'Llama 3.1 Community License'],
        ['meta llama 3 community license', 'Llama 3 Community License'],
        ['Llama 2 license', 'LLaMA 2 Custom License'],
    ])('reads %s as %s', (raw, id) => {
        expect(normalizeLicenseName(raw)).toBe(id);
        expect(licenseInfoFrom(raw).name).toBe(id);
    });

    it('allows commercial use for BSD, CC-BY, ISC and copyleft licences', () => {
        for (const name of ['BSD-3-Clause', 'CC-BY-4.0', 'ISC', 'GPL-3.0', 'MPL-2.0', 'CC0-1.0']) {
            expect(determineCommercialUse(name), name).toBe(true);
        }
        expect(licenseInfoFrom('GPL-3.0')).toMatchObject({ type: 'Copyleft', copyleft: true });
        expect(licenseInfoFrom('CC-BY-SA-4.0')).toMatchObject({ share_alike: true, attribution_required: true });
    });

    it('checks non-commercial before commercial', () => {
        for (const name of ['Non-Commercial License', 'flux-1-dev-non-commercial-license', 'CC BY-NC 4.0', 'cc-by-nc-sa-4.0', 'Stability AI Non-Commercial Research']) {
            expect(determineCommercialUse(name), name).toBe(false);
            expect(determineType(name), name).toBe('Non-Commercial');
        }
    });

    it('does not find a licence inside another word', () => {
        expect(determineType('Limited Permit')).toBe('Custom');
        expect(determineType('Tencent Hunyuan')).toBe('Custom');
        expect(mapSpdxToType('NCSA')).toBe('OSI');
        expect(inferLicenseFromTags(['transformers', 'summit', 'gemma', 'submitted'])).toBeUndefined();
    });

    it('takes the free choice of an OR expression and stays unknown for AND', () => {
        expect(licenseInfoFrom('MIT OR GPL-3.0-only')).toMatchObject({ name: 'MIT OR GPL-3.0-only', type: 'OSI', commercial_use: true });
        expect(licenseInfoFrom('(MIT OR CC-BY-NC-4.0)').commercial_use).toBe(true);
        expect(isUnknownLicense(licenseInfoFrom('MIT AND SomethingElse'))).toBe(true);
    });

    it('reads licence tags, and prefers the license: tag', () => {
        expect(inferLicenseFromTags(['mit', 'license:cc-by-nc-4.0'])).toBe('CC-BY-NC-4.0');
        expect(inferLicenseFromTags(['pytorch', 'license:bsd-3-clause'])).toBe('BSD-3-Clause');
        expect(inferLicenseFromTags(['license:gemma'])).toBe('Gemma');
    });
});

describe('unknown licences', () => {
    it.each([undefined, null, '', 'Unknown', 'other', 'NOASSERTION', 'SEE LICENSE IN LICENSE.md', 'license:unknown'])('makes no claim for %s', (raw) => {
        const info = licenseInfoFrom(raw);
        expect(isUnknownLicense(info)).toBe(true);
        expect(commercialUseOf(info)).toBeNull();
    });

    it('keeps an unrecognised name, without a commercial claim', () => {
        const info = licenseInfoFrom('Acme Model Terms');
        expect(info.name).toBe('Acme Model Terms');
        expect(commercialUseOf(info)).toBeNull();
        // A licence that names commercial use is not proof of it either.
        expect(commercialUseOf(licenseInfoFrom('Acme Commercial Terms'))).toBeNull();
    });

    it('still answers for known and for hand-entered licences', () => {
        expect(commercialUseOf(licenseInfoFrom('MIT'))).toBe(true);
        expect(commercialUseOf(licenseInfoFrom('cc-by-nc-4.0'))).toBe(false);
        expect(commercialUseOf({ ...UNKNOWN_LICENSE, name: 'My terms', commercial_use: true })).toBe(true);
        expect(commercialUseOf(licenseInfoFrom('UNLICENSED'))).toBe(false);
    });
});

describe('identifyLicenseText', () => {
    const MIT = 'MIT License\n\nCopyright (c) 2025 Someone\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including...\n\nThe above copyright notice and this permission notice shall be included in all copies.';

    it('names common licences from their wording', () => {
        expect(identifyLicenseText(MIT)).toBe('MIT');
        expect(identifyLicenseText('                                 Apache License\n                           Version 2.0, January 2004')).toBe('Apache-2.0');
        expect(identifyLicenseText('GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007 ... occasionally and noncommercially')).toBe('GPL-3.0');
        expect(identifyLicenseText('Redistribution and use in source and binary forms, with or without modification... Neither the name of')).toBe('BSD-3-Clause');
        expect(identifyLicenseText('Creative Commons Attribution-NonCommercial 4.0 International Public License')).toBe('CC-BY-NC-4.0');
    });

    it('does not name a licence with added conditions, or unknown text', () => {
        expect(identifyLicenseText(`"Commons Clause" License Condition v1.0\n${MIT}`)).toBeNull();
        expect(identifyLicenseText(`${MIT}\nOnly for non-commercial use.`)).toBeNull();
        expect(identifyLicenseText('Copyright 2025 Anthropic, PBC. All rights reserved.')).toBeNull();
        expect(identifyLicenseText('')).toBeNull();
    });
});
