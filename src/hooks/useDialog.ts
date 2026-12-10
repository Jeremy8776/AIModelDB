/**
 * Accessibility wiring for a modal dialog.
 *
 * Spread the returned props on the dialog's root element:
 *   const dialogProps = useDialog();
 *   <div {...dialogProps} className="fixed inset-0 ...">
 *
 * What it does while the element is mounted:
 *  - marks it as a modal dialog for screen readers;
 *  - names it from its first heading (or `label` when there is none);
 *  - moves focus inside, unless something inside already has it (autoFocus);
 *  - keeps Tab and Shift+Tab inside the dialog;
 *  - returns focus to where it was when the dialog closes.
 *
 * Invariant: the hook keys on the element, not on the component, so it works
 * for modals that render `null` while closed.
 */
import { useEffect, useState } from 'react';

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

export function useDialog(label?: string) {
    const [node, setNode] = useState<HTMLElement | null>(null);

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

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Tab') return;
            const target = nextTrappedFocus(node, document.activeElement, event.shiftKey);
            if (!target) return;
            event.preventDefault();
            target.focus();
        };
        node.addEventListener('keydown', onKeyDown);
        return () => {
            node.removeEventListener('keydown', onKeyDown);
            if (previous?.isConnected) previous.focus();
        };
    }, [node, label]);

    return { ref: setNode, role: 'dialog' as const, 'aria-modal': true as const, tabIndex: -1 };
}
