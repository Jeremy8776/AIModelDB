import { describe, it, expect, vi, afterEach } from 'vitest';
import { showConfirmation, showAlert, SHOW_CONFIRMATION_EVENT, ConfirmationRequest } from './confirmation';

function captureNext(): { detail: () => ConfirmationRequest | undefined; stop: () => void } {
    let detail: ConfirmationRequest | undefined;
    const listener = (e: Event) => { detail = (e as CustomEvent).detail; };
    window.addEventListener(SHOW_CONFIRMATION_EVENT, listener);
    return { detail: () => detail, stop: () => window.removeEventListener(SHOW_CONFIRMATION_EVENT, listener) };
}

describe('confirmation helpers', () => {
    let stop: (() => void) | undefined;
    afterEach(() => stop?.());

    it('showConfirmation sends the request on the show-confirmation event', () => {
        const capture = captureNext();
        stop = capture.stop;
        const onConfirm = vi.fn();

        showConfirmation({ title: 'Delete 3 models?', confirmText: 'Delete', onConfirm });

        expect(capture.detail()).toMatchObject({ title: 'Delete 3 models?', confirmText: 'Delete' });
        capture.detail()?.onConfirm();
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it('showAlert sends a single-button alert that needs no handler', () => {
        const capture = captureNext();
        stop = capture.stop;

        showAlert('No models selected', { message: 'Pick at least one.', confirmText: 'OK' });

        const detail = capture.detail();
        expect(detail).toMatchObject({ title: 'No models selected', message: 'Pick at least one.', confirmText: 'OK', type: 'alert' });
        expect(() => detail?.onConfirm()).not.toThrow();
    });

    it('does not block: code after the call runs before any answer', () => {
        const onConfirm = vi.fn();
        showConfirmation({ title: 'Restore?', onConfirm });
        expect(onConfirm).not.toHaveBeenCalled();
    });
});
