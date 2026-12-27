import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { SHOW_CONFIRMATION_EVENT, type ConfirmationRequest } from '../utils/confirmation';
import { requestDatabaseDelete, useDatabaseDelete } from './useDatabaseDelete';

vi.mock('react-i18next', () => import('../test/fakeTranslation'));

describe('useDatabaseDelete', () => {
    const requests: ConfirmationRequest[] = [];
    const calls: string[] = [];
    const onQuestion = (e: Event) => { requests.push((e as CustomEvent).detail); };
    const onReset = () => { calls.push('models'); };

    afterEach(() => {
        window.removeEventListener(SHOW_CONFIRMATION_EVENT, onQuestion);
        window.removeEventListener('hard-reset', onReset);
        requests.length = 0;
        calls.length = 0;
    });

    it('asks once, as a danger question, and only then clears all three lists', () => {
        window.addEventListener(SHOW_CONFIRMATION_EVENT, onQuestion);
        window.addEventListener('hard-reset', onReset);
        renderHook(() => useDatabaseDelete({
            stopSyncs: () => calls.push('stop'),
            clearServers: () => calls.push('servers'),
            clearSkills: () => calls.push('skills'),
            log: vi.fn(),
        }));

        requestDatabaseDelete();
        expect(requests).toHaveLength(1);
        expect(requests[0].type).toBe('danger');
        expect(calls).toEqual([]);

        requests[0].onConfirm();
        expect(calls).toEqual(['stop', 'models', 'servers', 'skills']);
    });
});
