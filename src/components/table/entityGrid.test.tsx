/** The header and the rows of a table must use the same columns, and no cell may span two. */
import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { model } from '../../services/mcp/agentFixtures.test-utils';
import type { MCPServer, Skill } from '../../types';
import { ModelRow } from '../ModelRow';
import { MCPRow } from '../views/MCPRow';
import { MCPTableHeader } from '../views/MCPTableHeader';
import { SkillsRow } from '../views/SkillsRow';
import { SkillsTableHeader } from '../views/SkillsTableHeader';
import { TableHeader } from './TableHeader';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));

const common = { sortDirection: 'asc' as const, onSortChange: () => { }, theme: 'dark' as const };
const server = { id: 's', name: 'Server' } as MCPServer;
const skill = { id: 'k', name: 'Skill', type: 'skill', origin: 'community' } as unknown as Skill;

describe('entity tables', () => {
    it.each([
        ['model header', <TableHeader {...common} sortKey="name" />],
        ['model row', <ModelRow m={model({ id: 'a' })} onOpen={() => { }} />],
        ['MCP header', <MCPTableHeader {...common} sortKey="name" />],
        ['MCP row', <MCPRow server={server} onOpen={() => { }} />],
        ['skill header', <SkillsTableHeader {...common} sortKey="name" />],
        ['skill row', <SkillsRow skill={skill} onOpen={() => { }} />],
    ])('%s has six cells in the shared grid', (_name, element) => {
        const grid = render(element).container.firstElementChild!;
        expect(grid).toHaveClass('grid', 'entity-grid');
        expect(grid.children).toHaveLength(6);
        expect(grid.querySelector('[class*="col-span"]')).toBeNull();
    });

    it('offers selection only for models: nothing acts on selected servers or skills', () => {
        const checkbox = (element: ReactElement) => render(element).container.querySelector('[role="checkbox"]');
        expect(checkbox(<TableHeader {...common} sortKey="name" />)).toHaveClass('shrink-0');
        expect(checkbox(<ModelRow m={model({ id: 'a' })} onOpen={() => { }} />)).toHaveClass('shrink-0');
        expect(checkbox(<MCPRow server={server} onOpen={() => { }} />)).toBeNull();
        expect(checkbox(<SkillsRow skill={skill} onOpen={() => { }} />)).toBeNull();
    });
});
