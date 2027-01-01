/** View state of the Skills tab (see useListState), with what its sidebar offers. */
import { useMemo } from 'react';
import { exportRecords } from '../services/exportService';
import type { Skill } from '../types';
import { applySkillFilters, distinctSkillFamilies, SKILL_SORT_KEYS, sortSkills, type SkillFilters } from '../utils/skillListLogic';
import { useListState, type ListContext } from './useListState';
import type { useSkills } from './useSkills';

export type SkillListState = ReturnType<typeof useSkillListState>;

const NO_FILTERS: SkillFilters = { type: 'all', origin: 'all', family: 'all', favoritesOnly: false };
const INITIAL_SORT = { key: 'name', direction: 'asc' } as const;
const save = (skills: Skill[]) => exportRecords({ skills });

type Store = Pick<ReturnType<typeof useSkills>, 'skills' | 'deleteSkills' | 'restoreSkills'>;

export function useSkillListState({ skills, deleteSkills, restoreSkills }: Store, context: ListContext) {
    const list = useListState({
        ...context,
        tab: 'skills', records: skills,
        noFilters: NO_FILTERS, applyFilters: applySkillFilters,
        sortKeys: SKILL_SORT_KEYS, initialSort: INITIAL_SORT, sortRecords: sortSkills,
        remove: deleteSkills, putBack: restoreSkills, save,
    });
    const families = useMemo(() => distinctSkillFamilies(skills), [skills]);
    return { ...list, families };
}
