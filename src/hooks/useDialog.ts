/**
 * Accessibility wiring for a modal dialog.
 *
 * Spread the returned props on the dialog's root element:
 *   const dialogProps = useDialog(undefined, onClose);
 *   <div {...dialogProps} className="fixed inset-0 ...">
 *
 * What it does while the element is mounted:
 *  - marks it as a modal dialog for screen readers;
 *  - names it from its first heading (or `label` when there is none);
 *  - moves focus inside, unless something inside already has it (autoFocus);
 *  - keeps Tab and Shift+Tab inside the dialog;
 *  - calls `onClose` on Escape;
 *  - returns focus to where it was when the dialog closes.
 *
 * Invariants:
 *  - The hook keys on the element, not on the component, so it works for modals
 *    that render `null` while closed.
 *  - Only the topmost open dialog answers a key, also when it has no `onClose`.
 *  - An Escape that something inside the dialog already used (an open dropdown,
 *    a suggestion list) does not close the dialog too. That code marks it with
 *    `event.preventDefault()`.
 */
import { useEffect, useRef, useState } from 'react';

const FOCUSABLE = [
    'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])', 'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])',
].join(',');

let headingId = 0;

/** Focusable descendants in tab order, skipping hidden ones. */
export function focusableIn(root: HTMLElement): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter((el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true');
}

/**
 * The element Tab should move to when focus would leave the dialog, or null
 * when the browser's own order is already right.
 */
export function nextTrappedFocus(root: HTMLElement, active: Element | null, backwards: boolean): HTMLElement | null {
    const items = focusableIn(root);
    if (items.length === 0) return root;
    const first = items[0];
    const last = items[items.length - 1];
    if (!active || !root.contains(active) || active === root) return backwards ? last : first;
    if (backwards && active === first) return last;
    if (!backwards && active === last) return first;
    return null;
}

interface OpenDialog {
    node: HTMLElement;
    /** Reads the current handler, so a new function on every render needs no new listener. */
    close: () => void;
}

/** Every open dialog, in the order they opened. */
const openDialogs: OpenDialog[] = [];

/** The last one opened, or the one inside it when both appeared in the same render. */
function topmostDialog(): OpenDialog | undefined {
    const last = openDialogs[openDialogs.length - 1];
    if (!last) return undefined;
    return [...openDialogs].reverse().find((dialog) => dialog !== last && last.node.contains(dialog.node)) ?? last;
}

// One listener on the window, so the keys also work when a click took focus out of the dialog.
function handleDialogKey(event: KeyboardEvent) {
    const dialog = topmostDialog();
    if (!dialog || event.defaultPrevented) return;
    if (event.key === 'Tab') {
        const target = nextTrappedFocus(dialog.node, document.activeElement, event.shiftKey);
        if (!target) return;
        event.preventDefault();
        target.focus();
        return;
    }
    // A held key would close every dialog in turn, and an IME uses Escape to drop its text.
    if (event.key !== 'Escape' || event.repeat || event.isComposing) return;
    event.preventDefault();
    dialog.close();
}

function registerDialog(dialog: OpenDialog): () => void {
    if (openDialogs.length === 0) window.addEventListener('keydown', handleDialogKey);
    openDialogs.push(dialog);
    return () => {
        openDialogs.splice(openDialogs.indexOf(dialog), 1);
        if (openDialogs.length === 0) window.removeEventListener('keydown', handleDialogKey);
    };
}

export function useDialog(label?: string, onClose?: () => void) {
    const [node, setNode] = useState<HTMLElement | null>(null);
    const onCloseRef = useRef(onClose);
    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!node) return;
        const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

        const heading = node.querySelector<HTMLElement>('h1, h2, h3');
        if (heading) {
            if (!heading.id) heading.id = `dialog-title-${++headingId}`;
            node.setAttribute('aria-labelledby', heading.id);
        } else if (label) {
            node.setAttribute('aria-label', label);
        }

        if (!node.contains(document.activeElement)) {
            const target = focusableIn(node)[0];
            if (target) target.focus();
            else {
                node.style.outline = 'none';
                node.focus();
            }
        }

        const unregister = registerDialog({ node, close: () => onCloseRef.current?.() });
        return () => {
            unregister();
            if (previous?.isConnected) previous.focus();
        };
    }, [node, label]);

    return { ref: setNode, role: 'dialog' as const, 'aria-modal': true as const, tabIndex: -1 };
}
