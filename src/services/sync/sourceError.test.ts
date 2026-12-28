import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSourceJson, SourceHttpError } from '../api/utils/source-http';
import { blockedSourceIn, splitSyncErrors, textWithoutTurnedOff, toSourceError, withoutTurnedOff } from './sourceError';

afterEach(() => vi.unstubAllGlobals());

const civitai = { id: 'civitai', name: 'Civitai' };

describe('toSourceError', () => {
    it('marks only a region block as something to turn off', () => {
        expect(toSourceError(civitai, new SourceHttpError('Blocked.', { status: 451 })))
            .toEqual({ source: 'Civitai', message: 'Blocked.', blockedSourceId: 'civitai' });
        expect(toSourceError(civitai, new SourceHttpError('Down.', { status: 503 }))).toEqual({ source: 'Civitai', message: 'Down.' });
        expect(toSourceError(civitai, 'odd')).toEqual({ source: 'Civitai', message: 'odd' });
    });
});

describe('stored MCP and Skills errors', () => {
    it('splits the separators both hooks use', () => {
        expect(splitSyncErrors('npm: a \u00b7 pypi: b')).toEqual(['npm: a', 'pypi: b']);
        expect(splitSyncErrors('x: a | y: b')).toEqual(['x: a', 'y: b']);
    });

    it('knows a region block by the message a request really gives, but not when only a part was blocked', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 451 })));
        const { message } = await fetchSourceJson('https://api.example.com/x').catch((e: Error) => e) as Error;
        expect(blockedSourceIn(`skills-directory: ${message}`)).toBe('skills-directory');
        expect(blockedSourceIn(`npm: 1 of 3 requests failed, so some records are missing. ${message}`)).toBeUndefined();
        expect(blockedSourceIn('npm: Request failed: 503')).toBeUndefined();
    });

    it('drops a blocked source once it is off', () => {
        const text = 'npm: down \u00b7 pulsemcp: api.pulsemcp.com is not available in your region (451).';
        expect(textWithoutTurnedOff(text, { npm: false })).toBe(text);
        expect(textWithoutTurnedOff(text, { pulsemcp: false })).toBe('npm: down');
        expect(textWithoutTurnedOff('pulsemcp: api.pulsemcp.com is not available in your region (451).', { pulsemcp: false })).toBeNull();
        expect(textWithoutTurnedOff(null)).toBeNull();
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
