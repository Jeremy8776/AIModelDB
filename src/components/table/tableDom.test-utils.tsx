/**
 * jsdom has no layout, so a virtual table would draw no rows. This gives `#root` a height of
 * ten rows and lets it scroll. Only test files import it.
 */
import type { ReactElement } from 'react';
import { render, type RenderOptions } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import type { RowState } from './EntityRow';

const ROW = 64;

export function useTableLayout(): void {
    beforeEach(() => {
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.id === 'root' ? 10 * ROW : ROW; });
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1000);
        Element.prototype.scrollTo = function (this: Element, options?: ScrollToOptions | number) {
            if (typeof options !== 'object') return;
            this.scrollTop = options.top ?? 0;
            this.dispatchEvent(new Event('scroll'));
        } as Element['scrollTo'];
    });
    afterEach(() => {
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });
}

/** Renders in an element with the id `root`, which the tables scroll with. */
export function renderInRoot(ui: ReactElement, options: RenderOptions = {}) {
    const root = document.body.appendChild(document.createElement('div'));
    root.id = 'root';
    return render(ui, { ...options, container: root });
}

export const rowState = <T,>(over: Partial<RowState<T>> = {}): RowState<T> => ({
    index: 0, isActive: false, isSelected: false, tabIndex: -1, onOpen: () => { }, onSelect: () => { }, onFocusRow: () => { }, ...over,
});
