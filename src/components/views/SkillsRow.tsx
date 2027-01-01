import React, { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Skill } from '../../types';
import { ENTITY_GRID } from '../table/entityGrid';
import { formatReleaseDateValue } from '../../utils/format';
import { skillOriginLabel, skillTypeLabel } from './skillLabels';

interface SkillsRowProps {
    skill: Skill;
    onOpen: (skill: Skill, element?: HTMLElement) => void;
    isActive?: boolean;
    isFocused?: boolean;
    onToggleFavorite?: (id: string) => void;
}

/**
 * Skill row. Shares the exact styling rules of ModelRow / MCPRow:
 * no decorative leading icon, no inline favorite star (favoriting happens
 * in the detail panel), shared grid, identical row states. Pure text +
 * text chips.
 */
export const SkillsRow = memo(function SkillsRow({
    skill,
    onOpen,
    isActive,
    isFocused,
}: SkillsRowProps) {
    const { t } = useTranslation();
    const rowBg = isActive
        ? 'border-accent/50 bg-accent/10 shadow-[0_0_15px_rgba(var(--accent-rgb,139,92,246),0.1)]'
        : 'border-border bg-bg-card';

    const textMain = 'text-text';
    const textSecondary = 'text-text-secondary';
    const subtleText = 'text-text-subtle';

    const originLabel = skillOriginLabel(t, skill);

    return (
        <div
            onClick={(e) => {
                const target = e.target as HTMLElement;
                if (target.closest('button') || target.closest('input')) return;
                onOpen(skill, e.currentTarget);
            }}
            className={`group/row relative ${ENTITY_GRID} w-full rounded-xl border ${rowBg} px-3 py-2 text-start transition cursor-pointer hover:border-accent ${isFocused ? 'ring-2 ring-accent z-10' : ''}`}
        >
            <div aria-hidden="true" />

            <div className="flex min-w-0 items-center gap-2 overflow-hidden text-start">
                <div className="flex min-w-0 flex-col">
                    <span dir="auto" className={`max-w-full self-start truncate text-sm ${textMain}`} title={skill.name}>{skill.name}</span>
                    <span dir="ltr" className={`max-w-full self-start truncate text-xs ${subtleText}`} title={skill.id}>{skill.id}</span>
                </div>
            </div>

            <div className={`truncate text-sm ${textSecondary}`}>
                {formatReleaseDateValue(skill.updated_at)}
            </div>

            <div className={`text-sm ${textSecondary}`}>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-input font-mono">{skillTypeLabel(t, skill)}</span>
            </div>

            <div className={`truncate text-sm ${textSecondary} capitalize`} title={skill.family || ''}>
                {skill.family || '—'}
            </div>

            <div className={`truncate text-sm ${textSecondary}`} title={originLabel}>
                {originLabel}
            </div>
        </div>
    );
});
