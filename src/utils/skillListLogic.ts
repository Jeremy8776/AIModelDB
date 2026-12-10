/**
 * Pure filter and sort rules for the Skills table.
 *
 * Invariants:
 *  - Favourites always sort first, whatever the sort key or direction.
 *  - Skills without a family sort last when sorting by family ascending.
 *  - No function changes its input array.
 */
import type { Skill } from '../types';
import type { SkillTypeFilter, SkillOriginFilter } from '../components/views/SkillsFiltersSidebar';
import type { SkillSortKey } from '../components/views/SkillsTableHeader';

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

/** Sidebar filters plus the global search query (matched on name, description, id and tags). */
export function filterSkills(skills: Skill[], filters: SkillFilters, query: string): Skill[] {
  const q = query.trim().toLowerCase();
  return skills.filter(s => {
    if (filters.favoritesOnly && !s.isFavorite) return false;
    if (filters.type !== 'all' && s.type !== filters.type) return false;
    if (filters.origin !== 'all' && s.origin !== filters.origin) return false;
    if (filters.family !== 'all' && s.family !== filters.family) return false;
    if (q && !`${s.name} ${s.description ?? ''} ${s.id} ${(s.tags || []).join(' ')}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export function sortSkills(skills: Skill[], sortKey: SkillSortKey, direction: 'asc' | 'desc'): Skill[] {
  const arr = [...skills];
  const dir = direction === 'asc' ? 1 : -1;
  return arr.sort((a, b) => {
    const favDelta = (b.isFavorite ? 1 : 0) - (a.isFavorite ? 1 : 0);
    if (favDelta !== 0) return favDelta;
    if (sortKey === 'release_date') {
      const aT = a.updated_at ? Date.parse(a.updated_at) : 0;
      const bT = b.updated_at ? Date.parse(b.updated_at) : 0;
      return (aT - bT) * dir;
    }
    if (sortKey === 'type') return a.type.localeCompare(b.type) * dir;
    if (sortKey === 'family') return (a.family || 'zzz').localeCompare(b.family || 'zzz') * dir;
    if (sortKey === 'origin') return a.origin.localeCompare(b.origin) * dir;
    return a.name.localeCompare(b.name) * dir;
  });
}
