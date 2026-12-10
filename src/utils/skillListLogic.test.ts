import { describe, it, expect } from 'vitest';
import type { Skill } from '../types';
import { distinctSkillFamilies, filterSkills, sortSkills, SkillFilters } from './skillListLogic';

const NO_FILTERS: SkillFilters = { type: 'all', origin: 'all', family: 'all', favoritesOnly: false };

const skill = (partial: Partial<Skill> & { id: string }): Skill => ({
  name: partial.id,
  type: 'skill',
  origin: 'community',
  ...partial,
} as Skill);

const skills = [
  skill({ id: 'a', name: 'Alpha', family: 'docs', tags: ['pdf'] }),
  skill({ id: 'b', name: 'Beta', family: 'code', isFavorite: true }),
  skill({ id: 'c', name: 'Gamma' }),
];

describe('distinctSkillFamilies', () => {
  it('lists each family once, sorted, skipping skills without one', () => {
    expect(distinctSkillFamilies([...skills, skill({ id: 'd', family: 'docs' })])).toEqual(['code', 'docs']);
  });
});

describe('filterSkills', () => {
  it('matches the query on tags as well as name and id', () => {
    expect(filterSkills(skills, NO_FILTERS, 'PDF').map(s => s.name)).toEqual(['Alpha']);
  });

  it('applies family and favourites filters', () => {
    expect(filterSkills(skills, { ...NO_FILTERS, family: 'code' }, '').map(s => s.name)).toEqual(['Beta']);
    expect(filterSkills(skills, { ...NO_FILTERS, favoritesOnly: true }, '').map(s => s.name)).toEqual(['Beta']);
  });
});

describe('sortSkills', () => {
  it('keeps favourites first in both directions', () => {
    expect(sortSkills(skills, 'name', 'asc').map(s => s.name)).toEqual(['Beta', 'Alpha', 'Gamma']);
    expect(sortSkills(skills, 'name', 'desc').map(s => s.name)).toEqual(['Beta', 'Gamma', 'Alpha']);
  });

  it('puts skills without a family last when sorting by family ascending', () => {
    expect(sortSkills(skills, 'family', 'asc').map(s => s.name)).toEqual(['Beta', 'Alpha', 'Gamma']);
  });

  it('does not change the input array', () => {
    const copy = [...skills];
    sortSkills(skills, 'name', 'desc');
    expect(skills).toEqual(copy);
  });
});
