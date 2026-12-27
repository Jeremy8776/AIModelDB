import { useEffect, RefObject } from 'react';
import { isDialogOpen, shortcutBlocked } from './shortcutGuard';

/**
 * Hook for managing keyboard shortcuts in the AIModelDB component.
 * 
 * Supported shortcuts:
 * - "/" or Ctrl+F - Focus the search input
 * - "r" - Trigger a refresh/sync operation
 * - "?" - Show keyboard shortcuts help
 * - Ctrl+, - Open settings
 * - Escape - Leave the current field
 *
 * They do nothing while the user types or a dialog is open (see shortcutGuard),
 * and a held key counts once.
 *
 * @param searchRef - Reference to the search input element
 * @param onRefresh - Callback function to execute when refresh shortcut is triggered
 */
export function useKeyboardShortcuts(
    searchRef: RefObject<HTMLInputElement | null>,
    onRefresh: () => void,
    options?: { onShowShortcuts?: () => void; onOpenSettings?: () => void }
): void {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.repeat) return;

            // Escape leaves the current field. In a dialog it closes the dialog instead (useDialog).
            if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && !isDialogOpen()) {
                (document.activeElement as HTMLElement)?.blur?.();
                return;
            }

            if (shortcutBlocked(e)) return;

            // "?" key - Show shortcuts help
            if (e.key === "?" && !e.ctrlKey && !e.altKey) {
                e.preventDefault();
                options?.onShowShortcuts?.();
                return;
            }

            // "/" key or Ctrl+F - Focus search input
            if (e.key === "/" || (e.ctrlKey && e.key.toLowerCase() === "f")) {
                e.preventDefault();
                searchRef.current?.focus();
            }

            // "r" key - Trigger refresh
            if (e.key.toLowerCase() === "r" && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                onRefresh();
            }

            // Ctrl+, - Open settings
            if (e.ctrlKey && e.key === ",") {
                e.preventDefault();
                options?.onOpenSettings?.();
            }
        };

        // Add event listener
        window.addEventListener("keydown", onKey);

        // Cleanup on unmount
        return () => window.removeEventListener("keydown", onKey);
    }, [searchRef, onRefresh, options]);
}
