/** The Skills table: its columns. The sort order is in utils/skillListLogic. */
import { useTranslation } from 'react-i18next';
import { Skill } from '../../types';
import type { SkillSortKey } from '../../utils/skillListLogic';
import { EntityTable, type TableProps } from '../table/EntityTable';
import { SkillsRow } from './SkillsRow';

export function SkillsTable(table: TableProps<Skill, SkillSortKey>) {
    const { t } = useTranslation();
    return (
        <EntityTable
            {...table}
            label={t('entityTabs.skills', { defaultValue: 'Skills' })}
            columns={[
                { key: 'name', label: t('skillsTable.name', { defaultValue: 'Name' }), first: 'asc' },
                { key: 'release_date', label: t('skillsTable.releaseDate', { defaultValue: 'Release Date' }), first: 'desc' },
                { key: 'type', label: t('skillsTable.type', { defaultValue: 'Type' }), first: 'asc' },
                { key: 'family', label: t('skillsTable.family', { defaultValue: 'Category' }), first: 'asc' },
                { key: 'origin', label: t('skillsTable.origin', { defaultValue: 'Origin' }), first: 'asc' },
            ]}
            renderRow={(skill, state) => <SkillsRow skill={skill} {...state} />}
        />
    );
}
