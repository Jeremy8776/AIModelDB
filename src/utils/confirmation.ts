/**
 * Opens the app's themed confirmation dialog (`ConfirmationToast`) from any
 * component or hook, in place of the native `alert` and `confirm`.
 *
 * It sends the 'show-confirmation' window event. `useWindowEvents` receives it
 * and stores the request in `useModalState`; `ModalManager` renders the dialog.
 *
 * Invariants:
 *  - Unlike the native calls, these do not block. Put the follow-up work in
 *    `onConfirm`; code after the call runs straight away.
 *  - The dialog closes itself after `onConfirm` runs, and on cancel.
 *  - Only one dialog shows at a time: a second request replaces the first.
 */

export interface ConfirmationRequest {
    title: string;
    message?: string;
    /** 'confirm' shows Cancel and Confirm. The other types show one button. */
    type?: 'confirm' | 'alert' | 'success' | 'error';
    confirmText?: string;
    cancelText?: string;
    onConfirm: () => void;
}

export const SHOW_CONFIRMATION_EVENT = 'show-confirmation';

/** Ask the user to confirm an action. */
export function showConfirmation(request: ConfirmationRequest): void {
    window.dispatchEvent(new CustomEvent(SHOW_CONFIRMATION_EVENT, { detail: request }));
}

/** Tell the user something, with a single button to dismiss it. */
export function showAlert(title: string, options: { message?: string; confirmText?: string } = {}): void {
    showConfirmation({ title, ...options, type: 'alert', onConfirm: () => { } });
}
