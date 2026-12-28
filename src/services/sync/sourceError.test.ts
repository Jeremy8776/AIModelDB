import { describe, expect, it } from 'vitest';
import { SourceHttpError } from '../api/utils/source-http';
import { toSourceError, withoutTurnedOff } from './sourceError';

const civitai = { id: 'civitai', name: 'Civitai' };

describe('toSourceError', () => {
    it('marks only a region block as something to turn off', () => {
        expect(toSourceError(civitai, new SourceHttpError('Blocked.', { status: 451 })))
            .toEqual({ source: 'Civitai', message: 'Blocked.', blockedSourceId: 'civitai' });
        expect(toSourceError(civitai, new SourceHttpError('Down.', { status: 503 }))).toEqual({ source: 'Civitai', message: 'Down.' });
        expect(toSourceError(civitai, 'odd')).toEqual({ source: 'Civitai', message: 'odd' });
    });
});

describe('withoutTurnedOff', () => {
    it('drops a blocked source once it is off, and keeps every other entry', () => {
        const blocked = { source: 'Civitai', message: 'Blocked.', blockedSourceId: 'civitai' };
        const other = { source: 'Kaggle Models', message: 'Down.' };
        expect(withoutTurnedOff([blocked, other], { civitai: true, kaggle: false })).toEqual([blocked, other]);
        expect(withoutTurnedOff([blocked, other], { civitai: false })).toEqual([other]);
        expect(withoutTurnedOff([blocked])).toEqual([blocked]);
    });
});
