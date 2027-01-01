/** The shared table for a screen reader and the keyboard: roles, counts, one Tab stop, and the focus. */
import { useState } from 'react';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EntityRow, NameCell } from './EntityRow';
import { EntityTable } from './EntityTable';
import { renderInRoot, useTableLayout } from './tableDom.test-utils';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));

interface Item { id: string; name: string }
const items = (count: number, from = 0): Item[] => Array.from({ length: count }, (_, i) => ({ id: `id${from + i}`, name: `Item ${from + i}` }));
const onOpen = vi.fn();
const setSort = vi.fn();
const selectPage = vi.fn();

function Page({ rows, totalRows }: { rows: Item[]; totalRows?: number }) {
    const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
    return (
        <EntityTable
            label="Items"
            rows={rows}
            totalRows={totalRows}
            columns={[{ key: 'name', label: 'Name', first: 'asc' }, { key: 'date', label: 'Date', first: 'desc' }]}
            sort={{ sortKey: 'name', sortDirection: 'desc', setSort }}
            selection={{
                selectedIds, selectPage,
                select: (item, on) => setSelectedIds(ids => new Set(on ? [...ids, item.id] : [...ids].filter(id => id !== item.id))),
            }}
            activeId="id1"
            onOpen={onOpen}
            theme="dark"
            renderRow={(item, state) => <EntityRow record={item} {...state}><NameCell name={item.name} id={item.id} /></EntityRow>}
        />
    );
}

const row = (name: string) => screen.getByText(name).closest<HTMLElement>('[role="row"]')!;
const press = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });
const tabStops = () => screen.getAllByRole('row').filter(item => item.tabIndex === 0);

describe('EntityTable', () => {
    useTableLayout();

    it('tells how many rows there are, which one this is, and how the list is ordered', () => {
        renderInRoot(<Page rows={items(100)} totalRows={500} />);
        expect(screen.getByRole('grid', { name: 'Items' })).toHaveAttribute('aria-rowcount', '501');
        expect(screen.getAllByRole('row').length).toBeLessThan(40); // the others are not drawn
        expect(row('Item 3')).toHaveAttribute('aria-rowindex', '5');
        expect(row('Item 1')).toHaveAttribute('aria-current', 'true');
        expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'descending');
        expect(screen.getByRole('columnheader', { name: 'Date' })).not.toHaveAttribute('aria-sort');
    });

    it('sorts from a title: the active column turns round, another starts its own way', () => {
        renderInRoot(<Page rows={items(3)} />);
        fireEvent.click(screen.getByRole('button', { name: 'Name' }));
        fireEvent.click(screen.getByRole('button', { name: 'Date' }));
        expect(setSort.mock.calls).toEqual([['name', 'asc'], ['date', 'desc']]);
    });

    it('has one row in the Tab order, and the arrows take the focus with them', () => {
        renderInRoot(<Page rows={items(100)} />);
        expect(tabStops()).toEqual([row('Item 0')]);
        press('ArrowDown');
        press('j');
        expect(row('Item 1')).toHaveFocus();
        expect(tabStops()).toEqual([row('Item 1')]);
        expect(within(row('Item 1')).getByRole('checkbox').tabIndex).toBe(0);
        expect(within(row('Item 2')).getByRole('checkbox').tabIndex).toBe(-1);
    });

    it('draws a row that is far down before it gets the focus, and keeps it when the page scrolls away', () => {
        renderInRoot(<Page rows={items(100)} />);
        for (let i = 0; i < 45; i++) press('ArrowDown');
        expect(row('Item 44')).toHaveFocus();
        document.getElementById('root')!.scrollTo({ top: 0 });
        expect(screen.getByText('Item 0')).toBeInTheDocument();
        expect(row('Item 44')).toHaveFocus();
    });

    it('opens and selects the current row, and a click makes a row the current one', () => {
        renderInRoot(<Page rows={items(5)} />);
        act(() => row('Item 2').focus());
        press('Enter');
        expect(onOpen).toHaveBeenLastCalledWith({ id: 'id2', name: 'Item 2' });
        press(' ');
        expect(row('Item 2')).toHaveAttribute('aria-selected', 'true');
        fireEvent.click(within(row('Item 2')).getByRole('checkbox'));
        expect(row('Item 2')).toHaveAttribute('aria-selected', 'false');
        expect(onOpen).toHaveBeenCalledTimes(1);
        press('ArrowDown');
        expect(row('Item 3')).toHaveFocus();
    });

    it('follows the record when the list changes, and lets go when it is deleted', () => {
        const { rerender } = renderInRoot(<Page rows={items(5)} />);
        act(() => row('Item 2').focus());
        rerender(<Page rows={[...items(2, 90), ...items(5)]} />); // two new ones above it
        expect(tabStops()).toEqual([row('Item 2')]);
        rerender(<Page rows={[...items(2), ...items(2, 3)]} />);
        expect(tabStops()).toEqual([row('Item 0')]);
    });
});
