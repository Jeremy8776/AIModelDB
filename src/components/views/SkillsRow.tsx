import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Skill } from '../../types';
import { EntityRow, NameCell, type RowState } from '../table/EntityRow';
import { formatReleaseDateValue } from '../../utils/format';
import { skillOriginLabel, skillTypeLabel } from './skillLabels';

/** One skill, in the columns of SkillsTable. */
export const SkillsRow = memo(function SkillsRow({ skill, ...state }: RowState<Skill> & { skill: Skill }) {
    const { t } = useTranslation();
    const textSecondary = 'text-text-secondary';

    const originLabel = skillOriginLabel(t, skill);

    return (
        <EntityRow record={skill} {...state}>
            <NameCell name={skill.name} id={skill.id} />

            <div role="gridcell" className={`truncate text-sm ${textSecondary}`}>
                {formatReleaseDateValue(skill.updated_at)}
            </div>

            <div role="gridcell" className={`text-sm ${textSecondary}`}>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-input font-mono">{skillTypeLabel(t, skill)}</span>
            </div>

            <div role="gridcell" className={`truncate text-sm ${textSecondary} capitalize`} title={skill.family || ''}>
                {skill.family || '—'}
            </div>

            <div role="gridcell" className={`truncate text-sm ${textSecondary}`} title={originLabel}>
                {originLabel}
            </div>
        </EntityRow>
    );
});
