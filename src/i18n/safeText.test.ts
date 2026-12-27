import { afterEach, describe, expect, it, vi } from 'vitest';
import i18next from 'i18next';
import { safeText } from './safeText';

const settings = { lng: 'de', fallbackLng: 'en', resources: { de: { translation: { greeting: 'Hallo {{name}}' } } } };

describe('safeText', () => {
    afterEach(() => vi.restoreAllMocks());

    it('gives the filled English text before translations have started', () => {
        expect(safeText('greeting', 'Hello {{name}}', { name: 'Ada' })).toBe('Hello Ada');
        expect(safeText('greeting', 'Hello {{name}}')).toBe('Hello {{name}}');
    });

    it('gives the translation once started, and English for an unknown key', async () => {
        await i18next.init(settings);
        expect(safeText('greeting', 'Hello {{name}}', { name: 'Ada' })).toBe('Hallo Ada');
        expect(safeText('other', 'Other {{name}}', { name: 'Ada' })).toBe('Other Ada');
    });

    it('never throws', async () => {
        await i18next.init(settings);
        vi.spyOn(i18next, 't').mockImplementation(() => { throw new Error('broken'); });
        expect(safeText('greeting', 'Hello')).toBe('Hello');
    });
});
