/**
 * View state for the Skills tab: sidebar filters, sort, pagination
 * and the open skill. The data itself comes from `useSkills`.
 * Mirrors `useMcpListState`; the same invariants apply.
 */
import { useCallback, useMemo, useState } from 'react';
import { Skill } from '../types';
import { SKILL_SORT_KEYS } from '../components/views/SkillsTableHeader';
import { applySkillFilters, distinctSkillFamilies, sortSkills, type SkillFilters } from '../utils/skillListLogic';
import { searchRecords } from '../utils/searchMatch';
import { useListSort } from './useListSort';
import { usePagedList } from './usePagedList';
import { keepAll, type KeepNew } from './useWhatIsNew';

export type SkillListState = ReturnType<typeof useSkillListState>;

const NO_FILTERS: SkillFilters = { type: 'all', origin: 'all', family: 'all', favoritesOnly: false };

export function useSkillListState(skills: Skill[], query: string, visible = true, keep: KeepNew = keepAll) {
  const [skillFilters, setAllFilters] = useState(NO_FILTERS);
  const [skillSelected, setSkillSelected] = useState<Skill | null>(null);
  const skillSort = useListSort('skills', SKILL_SORT_KEYS, { key: 'name', direction: 'asc' }, query);
  const { sortKey, sortDirection } = skillSort;

  const setSkillFilters = useCallback((changes: Partial<SkillFilters>) => setAllFilters(current => ({ ...current, ...changes })), []);
  const clearSkillFilters = useCallback(() => setAllFilters(NO_FILTERS), []);

  const skillFamilies = useMemo(() => distinctSkillFamilies(skills), [skills]);

  const skillsMatched = useMemo(() => searchRecords('skills', keep('skills', skills), query), [skills, query, keep]);
  const skillsFiltered = useMemo(() => applySkillFilters(skillsMatched, skillFilters), [skillsMatched, skillFilters]);
  const skillsSorted = useMemo(
    () => (visible ? sortSkills(skillsFiltered, sortKey, sortDirection, query) : skillsFiltered),
    [visible, skillsFiltered, sortKey, sortDirection, query]
  );
  const paged = usePagedList(skillsSorted, `${query}|${sortKey}|${sortDirection}|${JSON.stringify(skillFilters)}`);

  const currentSkillSelected = useMemo(
    () => skillSelected ? skills.find(skill => skill.id === skillSelected.id) || null : null,
    [skillSelected, skills]
  );

  return {
    skillFilters, setSkillFilters, clearSkillFilters,
    hasSkillFilters: JSON.stringify(skillFilters) !== JSON.stringify(NO_FILTERS),
    skillFamilies,
    skillSelected, setSkillSelected,
    currentSkillSelected,
    skillSort,
    /** Every skill that the search finds, before the sidebar filters. */
    skillsMatched,
    skillPage: paged.page, setSkillPage: paged.setPage,
    skillPageSize: paged.pageSize, setSkillPageSize: paged.setPageSize,
    skillTotalPages: paged.totalPages,
    skillPageItems: paged.pageItems,
  };
}
