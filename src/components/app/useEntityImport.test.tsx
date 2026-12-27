import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MCPServer, Skill } from '../../types';
import { useEntityImport } from './useEntityImport';

const server = (id: string): MCPServer => ({ id, name: id, source: 'npm', tags: [], editedFields: [] });
const skill: Skill = { id: 's', name: 'S', type: 'skill', origin: 'third-party', source: 'x', redistributable: 'yes' };

describe('useEntityImport', () => {
    it('hands both lists to the stores to merge and reports what was new', () => {
        const mergeServers = vi.fn();
        const mergeSkills = vi.fn();
        const setImportToast = vi.fn();
        const { result } = renderHook(() => useEntityImport({
            models: [], servers: [server('a')], mergeServers, skills: [], mergeSkills, setImportToast, log: () => { },
        }));

        act(() => result.current.importEntities([server('a'), server('b')], [skill]));

        expect(mergeServers).toHaveBeenCalledWith([server('a'), server('b')]);
        expect(mergeSkills).toHaveBeenCalledWith([skill]);
        expect(setImportToast).toHaveBeenCalledWith(expect.objectContaining({ scope: 'import', found: 3, added: 2, updated: 1 }));
    });
});
