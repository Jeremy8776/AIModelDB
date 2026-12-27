import { describe, expect, it } from 'vitest';
import { toDateInput } from './dateInput';

describe('toDateInput', () => {
    it('keeps a calendar day as it is', () => {
        expect(toDateInput('2024-05-01')).toBe('2024-05-01');
    });

    it('gives the local day of a moment in time', () => {
        expect(toDateInput(new Date(2024, 0, 9, 12).toISOString())).toBe('2024-01-09');
        expect(toDateInput('May 5, 2024')).toBe('2024-05-05');
    });

    it.each(['Unknown', '2024-13-45', '', null, undefined])('gives an empty box for %s', value => {
        expect(toDateInput(value)).toBe('');
    });
});
