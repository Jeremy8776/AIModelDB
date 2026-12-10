import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESKTOP_DOWNLOAD_URL, isHostedBuild, readHostedFlag } from './hosted';

describe('readHostedFlag', () => {
    it('is on only for the exact values true and 1', () => {
        expect(readHostedFlag({ VITE_HOSTED: 'true' })).toBe(true);
        expect(readHostedFlag({ VITE_HOSTED: '1' })).toBe(true);
    });

    it('is off when the flag is missing, empty or anything else', () => {
        expect(readHostedFlag(undefined)).toBe(false);
        expect(readHostedFlag({})).toBe(false);
        expect(readHostedFlag({ VITE_HOSTED: '' })).toBe(false);
        expect(readHostedFlag({ VITE_HOSTED: 'false' })).toBe(false);
        expect(readHostedFlag({ VITE_HOSTED: 'TRUE' })).toBe(false);
        expect(readHostedFlag({ VITE_HOSTED: 'yes' })).toBe(false);
    });
});

describe('isHostedBuild', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('is off by default, so Electron and dev builds are unchanged', () => {
        expect(isHostedBuild()).toBe(false);
    });

    it('follows VITE_HOSTED', () => {
        vi.stubEnv('VITE_HOSTED', 'true');
        expect(isHostedBuild()).toBe(true);
    });
});

describe('DESKTOP_DOWNLOAD_URL', () => {
    it('points at the GitHub releases of this repo', () => {
        expect(DESKTOP_DOWNLOAD_URL).toBe('https://github.com/Jeremy8776/AIModelDB/releases');
    });
});
