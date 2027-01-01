/** The header and the rows of a table must use the same columns, and no cell may span two. */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { model, server, skill } from '../../services/mcp/agentFixtures.test-utils';
import { settingsWrapper } from '../../hooks/settings.test-utils';
import { MCPTable } from '../views/MCPTable';
import { SkillsTable } from '../views/SkillsTable';
import { ModelTable } from './ModelTable';
import { renderInRoot, useTableLayout } from './tableDom.test-utils';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));

const table = {
    sort: { sortKey: 'name' as const, sortDirection: 'asc' as const, setSort: () => { } },
    selection: { selectedIds: new Set<string>(), select: () => { }, selectPage: () => { } },
    activeId: null, onOpen: () => { }, theme: 'dark' as const,
};
const { Wrapper } = settingsWrapper({ currency: 'USD' });

describe('entity tables', () => {
    useTableLayout();

    it.each([
        ['Models', <ModelTable {...table} rows={[model()]} hasMore={false} sentinelRef={{ current: null }} totalCount={1} />],
        ['MCP Servers', <MCPTable {...table} rows={[server()]} />],
        ['Skills', <SkillsTable {...table} rows={[skill()]} />],
    ])('%s: the title row and a record have six cells in the shared grid, with a box to select', (name, element) => {
        renderInRoot(element, { wrapper: Wrapper });
        expect(screen.getByRole('grid', { name })).toBeInTheDocument();
        const rows = screen.getAllByRole('row');
        expect(rows).toHaveLength(2);
        rows.forEach((row, index) => {
            expect(row).toHaveClass('grid', 'grid-cols-12', 'entity-grid');
            const cells = [...row.children];
            expect(cells.map(cell => cell.getAttribute('role'))).toEqual(Array(6).fill(index === 0 ? 'columnheader' : 'gridcell'));
            expect(row.querySelector('[class*="col-span"]')).toBeNull();
            expect(cells[0].querySelector('[role="checkbox"]')).toHaveClass('shrink-0');
        });
    });
});
