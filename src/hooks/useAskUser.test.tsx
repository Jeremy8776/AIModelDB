import { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ModalProvider, useModal } from '../context/ModalContext';
import { useAskUser } from './useAskUser';

const mount = () => renderHook(() => ({ ask: useAskUser(), modal: useModal() }), {
    wrapper: ({ children }: { children: ReactNode }) => <ModalProvider>{children}</ModalProvider>,
}).result;

describe('useAskUser', () => {
    it('answers no when another message takes the place of the question, and leaves that message open', async () => {
        const result = mount();
        let answer!: Promise<boolean>;
        await act(async () => { answer = result.current.ask({ title: 'Go on?' }); });
        const other = { title: 'Changes could not be saved', onConfirm: vi.fn() };
        await act(async () => { result.current.modal.setConfirmationToast(other); });
        expect(await answer).toBe(false);
        expect(result.current.modal.confirmationToast).toBe(other);
    });

    it('answers no when the job is stopped, and closes the question', async () => {
        const result = mount();
        const job = new AbortController();
        let answer!: Promise<boolean>;
        await act(async () => { answer = result.current.ask({ title: 'Go on?' }, job.signal); });
        await act(async () => { job.abort(); });
        expect(await answer).toBe(false);
        expect(result.current.modal.confirmationToast).toBeNull();
    });
});
