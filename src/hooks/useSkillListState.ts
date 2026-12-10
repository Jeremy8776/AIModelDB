/**
 * View state for the Skills tab: sidebar filters, sort, pagination, row
 * selection and the open skill. The data itself comes from `useSkills`.
 * Mirrors `useMcpListState`; the same invariants apply.
 */
import { useEffect, useMemo, useState } from 'react';
import { Skill } from '../types';
import { SkillTypeFilter, SkillOriginFilter } from '../components/views/SkillsFiltersSidebar';
import { SkillSortKey } from '../components/views/SkillsTableHeader';
import { distinctSkillFamilies, filterSkills, sortSkills } from '../utils/skillListLogic';

export type SkillListState = ReturnType<typeof useSkillListState>;

export function useSkillListState(skills: Skill[], query: string) {
  const [skillType, setSkillType] = useState<SkillTypeFilter>('all');
  const [skillOrigin, setSkillOrigin] = useState<SkillOriginFilter>('all');
  const [skillFamily, setSkillFamily] = useState<string>('all');
  const [skillFavoritesOnly, setSkillFavoritesOnly] = useState(false);
  const [skillSelected, setSkillSelected] = useState<Skill | null>(null);
  const [skillSortKey, setSkillSortKey] = useState<SkillSortKey>('name');
  const [skillSortDirection, setSkillSortDirection] = useState<'asc' | 'desc'>('asc');
  const [skillSelectedIds, setSkillSelectedIds] = useState<Set<string>>(new Set());
  const [skillPage, setSkillPage] = useState(1);
  const [skillPageSize, setSkillPageSize] = useState<number | null>(100);

  const skillFamilies = useMemo(() => distinctSkillFamilies(skills), [skills]);

  const skillsFiltered = useMemo(() => filterSkills(skills, {
    type: skillType,
    origin: skillOrigin,
    family: skillFamily,
    favoritesOnly: skillFavoritesOnly,
  }, query), [skills, skillType, skillOrigin, skillFamily, skillFavoritesOnly, query]);

  const skillsSorted = useMemo(
    () => sortSkills(skillsFiltered, skillSortKey, skillSortDirection),
    [skillsFiltered, skillSortKey, skillSortDirection]
  );

  const skillTotalPages = skillPageSize ? Math.max(1, Math.ceil(skillsSorted.length / skillPageSize)) : 1;
  const skillPageItems = useMemo(() => {
    if (!skillPageSize) return skillsSorted;
    const start = (skillPage - 1) * skillPageSize;
    return skillsSorted.slice(start, start + skillPageSize);
  }, [skillsSorted, skillPage, skillPageSize]);

  useEffect(() => {
    if (skillPage > skillTotalPages) setSkillPage(1);
  }, [skillPage, skillTotalPages]);

  const currentSkillSelected = useMemo(
    () => skillSelected ? skills.find(skill => skill.id === skillSelected.id) || null : null,
    [skillSelected, skills]
  );

  return {
    skillType, setSkillType,
    skillOrigin, setSkillOrigin,
    skillFamily, setSkillFamily,
    skillFamilies,
    skillFavoritesOnly, setSkillFavoritesOnly,
    skillSelected, setSkillSelected,
    currentSkillSelected,
    skillSortKey, setSkillSortKey,
    skillSortDirection, setSkillSortDirection,
    skillSelectedIds, setSkillSelectedIds,
    skillPage, setSkillPage,
    skillPageSize, setSkillPageSize,
    skillTotalPages,
    skillPageItems,
  };
}
