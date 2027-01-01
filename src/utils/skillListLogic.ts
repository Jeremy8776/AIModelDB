/**
 * Pure filter and sort rules for the Skills table.
 *
 * Invariants:
 *  - Favourites always sort first, whatever the sort key or direction. A search by best match is the exception.
 *  - Skills without a family sort last when sorting by family ascending.
 *  - Skills without a date sort last in both directions.
 *  - No function changes its input array.
 */
import type { Skill } from '../types';
import type { SkillTypeFilter, SkillOriginFilter } from '../components/views/SkillsFiltersSidebar';
import type { MATCH } from '../hooks/useListSort';
import { compareNumbers, dateValue } from './compare';
import { searchRecords, sortByMatch } from './searchMatch';

export const SKILL_SORT_KEYS = ['name', 'release_date', 'type', 'family', 'origin'] as const;
export type SkillSortKey = typeof SKILL_SORT_KEYS[number];

export interface SkillFilters {
  type: SkillTypeFilter;
  origin: SkillOriginFilter;
  /** A family name, or 'all'. */
  family: string;
  favoritesOnly: boolean;
}

/** Distinct, sorted family names: the choices in the family filter. */
export function distinctSkillFamilies(skills: Skill[]): string[] {
  const set = new Set<string>();
  skills.forEach(s => { if (s.family) set.add(s.family); });
  return Array.from(set).sort();
}

/** Sidebar filters plus the search box (see ./searchMatch). */
export function filterSkills(skills: Skill[], filters: SkillFilters, query: string): Skill[] {
  return applySkillFilters(searchRecords('skills', skills, query), filters);
}

export function applySkillFilters(skills: Skill[], filters: SkillFilters): Skill[] {
  return skills.filter(s => {
    if (filters.favoritesOnly && !s.isFavorite) return false;
    if (filters.type !== 'all' && s.type !== filters.type) return false;
    if (filters.origin !== 'all' && s.origin !== filters.origin) return false;
    if (filters.family !== 'all' && s.family !== filters.family) return false;
    return true;
  });
}

export function sortSkills(skills: Skill[], sortKey: SkillSortKey | typeof MATCH, direction: 'asc' | 'desc', query = ''): Skill[] {
  if (sortKey === 'match') return sortByMatch('skills', skills, query);
  const arr = [...skills];
  const dir = direction === 'asc' ? 1 : -1;
  return arr.sort((a, b) => {
    const favDelta = (b.isFavorite ? 1 : 0) - (a.isFavorite ? 1 : 0);
    if (favDelta !== 0) return favDelta;
    if (sortKey === 'release_date') {
      return compareNumbers(dateValue(a.updated_at), dateValue(b.updated_at), direction);
    }
    if (sortKey === 'type') return a.type.localeCompare(b.type) * dir;
    if (sortKey === 'family') return (a.family || 'zzz').localeCompare(b.family || 'zzz') * dir;
    if (sortKey === 'origin') return a.origin.localeCompare(b.origin) * dir;
    return a.name.localeCompare(b.name) * dir;
  });
}
