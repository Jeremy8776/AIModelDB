import { describe, expect, it } from 'vitest';
import i18n, { directionFor, translateToLanguage } from './index';

describe('page direction', () => {
    it('is right to left for Arabic only', () => {
        expect(directionFor('ar')).toBe('rtl');
        expect(directionFor('ar-EG')).toBe('rtl');
        expect(directionFor('en')).toBe('ltr');
        expect(directionFor('ja')).toBe('ltr');
        expect(directionFor(undefined)).toBe('ltr');
    });

    it('follows the active language on the document', async () => {
        await translateToLanguage('ar');
        expect(document.documentElement.dir).toBe('rtl');
        expect(document.documentElement.lang).toBe('ar');
        await translateToLanguage('en');
        expect(document.documentElement.dir).toBe('ltr');
        expect(i18n.language).toBe('en');
    });
});
