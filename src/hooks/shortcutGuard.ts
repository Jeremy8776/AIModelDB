/**
 * When a keyboard shortcut must not act. Every window-wide key listener asks
 * here, so the rules are the same for the app shortcuts and the table rows.
 *
 * A shortcut stays quiet when:
 *  - something else already used the key (`preventDefault`);
 *  - a dialog is open: the page behind it is not in use;
 *  - the user is typing in a field or has a dropdown focused.
 */

const FIELD = 'input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable=""], [contenteditable="true"], [role="combobox"]';
/** Controls that use Enter and Space themselves. */
const CONTROL = 'button, a[href], summary, video, audio, input, [role="checkbox"], [role="tab"]';

export const isDialogOpen = (): boolean => document.querySelector('[aria-modal="true"]') !== null;

const focusIsIn = (selector: string): boolean => document.activeElement?.closest(selector) != null;

export function shortcutBlocked(event: KeyboardEvent): boolean {
    return event.defaultPrevented || event.isComposing || isDialogOpen() || focusIsIn(FIELD);
}

/**
 * For Escape on an open panel. It looks at where the key was pressed, not at the focus now:
 * Escape in a field only leaves that field, and useKeyboardShortcuts may already have done so.
 */
export function escapeBlocked(event: KeyboardEvent): boolean {
    return event.defaultPrevented || event.isComposing || event.repeat || isDialogOpen()
        || (event.target instanceof Element && event.target.closest(FIELD) !== null);
}

/** For Enter and Space: also leave the key to the button or checkbox that has the focus. */
export function activationBlocked(event: KeyboardEvent): boolean {
    return shortcutBlocked(event) || focusIsIn(CONTROL);
}
