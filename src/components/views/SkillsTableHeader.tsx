/** Sortable header row for the Skills table. Same grid as the Models header. */
import { useTranslation } from 'react-i18next';
import type { SortDirection } from '../../utils/compare';
import { ENTITY_GRID } from '../table/entityGrid';
import { SortButton } from '../table/SortButton';

export const SKILL_SORT_KEYS = ['name', 'release_date', 'type', 'family', 'origin'] as const;
export type SkillSortKey = typeof SKILL_SORT_KEYS[number];

export interface SkillsTableHeaderProps {
    sortKey: SkillSortKey | 'match';
    sortDirection: SortDirection;
    onSortChange: (key: SkillSortKey, direction: SortDirection) => void;
    theme: 'light' | 'dark';
}

export function SkillsTableHeader({ sortKey, sortDirection, onSortChange, theme }: SkillsTableHeaderProps) {
    const { t } = useTranslation();
    const textSubtle = theme === 'dark' ? 'text-zinc-400' : 'text-gray-800';
    const column = (key: SkillSortKey, label: string, first: SortDirection) => (
        <SortButton label={label} first={first} active={sortKey === key ? sortDirection : null} onSort={direction => onSortChange(key, direction)} />
    );

    return (
        <div className={`${ENTITY_GRID} px-5 py-2 text-xs ${textSubtle} border-b`}>
            <div aria-hidden="true" />
            {column('name', t('skillsTable.name', { defaultValue: 'Name' }), 'asc')}
            {column('release_date', t('skillsTable.releaseDate', { defaultValue: 'Release Date' }), 'desc')}
            {column('type', t('skillsTable.type', { defaultValue: 'Type' }), 'asc')}
            {column('family', t('skillsTable.family', { defaultValue: 'Category' }), 'asc')}
            {column('origin', t('skillsTable.origin', { defaultValue: 'Origin' }), 'asc')}
        </div>
    );
}
