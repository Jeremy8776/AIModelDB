/** Filters of the Skills tab. */
import { useTranslation } from 'react-i18next';
import { SkillType, SkillOrigin } from '../../types';
import type { SkillFilters } from '../../utils/skillListLogic';
import { FilterCheckbox, FilterPanel, FilterSelect } from '../layout/FilterPanel';
import { skillOriginLabels, skillTypeLabels } from './skillLabels';

export type SkillTypeFilter = 'all' | SkillType;
export type SkillOriginFilter = 'all' | SkillOrigin;

export interface SkillsFiltersSidebarProps {
    families: string[];
    filters: SkillFilters;
    onChange: (changes: Partial<SkillFilters>) => void;
    hasFilters: boolean;
    onClear: () => void;
}

export function SkillsFiltersSidebar({ families, filters, onChange, hasFilters, onClear }: SkillsFiltersSidebarProps) {
    const { t } = useTranslation();
    const all = { value: 'all', label: t('common.all', { defaultValue: 'All' }) };
    const choices = (labels: Record<string, string>) => [all, ...Object.entries(labels).map(([value, label]) => ({ value, label }))];

    return (
        <FilterPanel hasFilters={hasFilters} onClear={onClear}>
            <FilterCheckbox label={t('filters.favoritesOnly')} checked={filters.favoritesOnly} onChange={favoritesOnly => onChange({ favoritesOnly })} />
            <FilterSelect
                label={t('skillsFilters.type', { defaultValue: 'Type' })}
                value={filters.type}
                onChange={v => onChange({ type: v as SkillTypeFilter })}
                options={choices(skillTypeLabels(t))}
            />
            <FilterSelect
                label={t('skillsFilters.origin', { defaultValue: 'Origin' })}
                value={filters.origin}
                onChange={v => onChange({ origin: v as SkillOriginFilter })}
                options={choices(skillOriginLabels(t))}
            />
            <FilterSelect
                label={t('skillsFilters.family', { defaultValue: 'Category' })}
                value={filters.family}
                onChange={family => onChange({ family })}
                options={[all, ...families.map(f => ({ value: f, label: f }))]}
            />
        </FilterPanel>
    );
}
