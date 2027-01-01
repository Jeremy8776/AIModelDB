import type { ReactNode } from 'react';
import { ExternalLink, Box, Zap, Key, Cpu, Plug } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { commercialUseOf } from '../../services/api/utils/license-utils';
import { Skill } from '../../types';
import { openExternalUrl } from '../../utils/electron';
import { LastConfirmed } from '../detail/LastConfirmed';
import { SourceBadges } from '../detail/SourceBadges';
import { CommandBlock } from '../detail/CommandBlock';
import { DetailShell } from '../detail/DetailShell';
import { Capabilities, Fact, LinkRow, Section, TagList } from '../detail/parts';
import { fmtDate } from '../../utils/format';
import { skillInstallCommand } from '../../utils/skillInstall';
import { redistributionLabel, skillOriginLabel, skillTypeLabel } from './skillLabels';

interface SkillsDetailPanelProps {
    skill: Skill;
    onClose: () => void;
    onToggleFavorite: () => void;
    onDelete: () => void;
}

/** Detail panel of the open skill: how to install it, what it needs and where it comes from. */
export function SkillsDetailPanel({ skill, ...actions }: SkillsDetailPanelProps) {
    const { t } = useTranslation();
    const meta = (skill._meta || {}) as { author?: { name?: string }; version?: string; homepage?: string };
    const requires = skill.requires || {};
    const installCommand = skillInstallCommand(skill);
    const commercial = commercialUseOf(skill.license);
    const hasRequirements =
        (Array.isArray(requires.mcps) && requires.mcps.length > 0)
        || (Array.isArray(requires.plugins) && requires.plugins.length > 0)
        || (Array.isArray(requires.api_keys) && requires.api_keys.length > 0)
        || (Array.isArray(requires.runtimes) && requires.runtimes.length > 0);

    return (
        <DetailShell
            {...actions}
            record={skill}
            deleteTitle={t('skillsDetail.deleteTitle', { defaultValue: 'Delete skill' })}
            badges={(
                <>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-input font-mono">{skillTypeLabel(t, skill)}</span>
                    {meta.version && <span className="text-xs text-text-secondary">v{meta.version}</span>}
                    {meta.author?.name && <span className="text-xs text-text-secondary">· {meta.author.name}</span>}
                </>
            )}
        >
            <Capabilities names={skill.capabilities} />
            <div className="mt-4 space-y-4">
                {installCommand && (
                    <CommandBlock label={t('skillsDetail.install', { defaultValue: 'Install' })} text={installCommand} copyLabel={t('common.copy', { defaultValue: 'Copy' })} />
                )}

                {skill.triggers && skill.triggers.length > 0 && (
                    <Section title={t('skillsDetail.triggers', { defaultValue: 'Activates when' })}>
                        <p className="mb-2 text-xs text-text-secondary leading-relaxed">
                            {t('skillsDetail.triggersHelp', { defaultValue: 'Example phrases that trigger this skill in a conversation.' })}
                        </p>
                        <div className="space-y-1">
                            {skill.triggers.map((tr, i) => (
                                <div key={i} className="rounded bg-bg-input px-2 py-1 text-xs text-text font-medium">
                                    "{tr}"
                                </div>
                            ))}
                        </div>
                    </Section>
                )}

                 {hasRequirements && (
                    <Section title={t('skillsDetail.requirements', { defaultValue: 'Requires' })}>
                        <div className="space-y-2">
                            {Array.isArray(requires.api_keys) && requires.api_keys.length > 0 && (
                                <RequirementRow icon={<Key size={12} />} label={t('skillsDetail.apiKeys', { defaultValue: 'API keys' })} items={requires.api_keys} highlight />
                            )}
                            {Array.isArray(requires.runtimes) && requires.runtimes.length > 0 && (
                                <RequirementRow icon={<Cpu size={12} />} label={t('skillsDetail.runtimes', { defaultValue: 'Runtimes' })} items={requires.runtimes} />
                            )}
                            {Array.isArray(requires.mcps) && requires.mcps.length > 0 && (
                                <RequirementRow icon={<Zap size={12} />} label={t('skillsDetail.mcps', { defaultValue: 'MCP servers' })} items={requires.mcps} />
                            )}
                            {Array.isArray(requires.plugins) && requires.plugins.length > 0 && (
                                <RequirementRow icon={<Plug size={12} />} label={t('skillsDetail.plugins', { defaultValue: 'Plugins' })} items={requires.plugins} />
                            )}
                        </div>
                    </Section>
                )}

                <Section title={t('skillsDetail.classification', { defaultValue: 'Classification' })}>
                    <div className="space-y-1 text-xs">
                        <Fact label={t('skillsDetail.type', { defaultValue: 'Type' })}>{skillTypeLabel(t, skill)}</Fact>
                        <Fact label={t('skillsDetail.origin', { defaultValue: 'Origin' })}>{skillOriginLabel(t, skill)}</Fact>
                        {skill.family && <Fact label={t('skillsDetail.category', { defaultValue: 'Category' })}>{skill.family}</Fact>}
                        <Fact label={t('skillsDetail.redistributable', { defaultValue: 'Redistributable' })}>{redistributionLabel(t, skill)}</Fact>
                    </div>
                </Section>

                {skill.tags && skill.tags.length > 0 && (
                    <Section title={t('skillsDetail.tags', { defaultValue: 'Tags' })}>
                        <TagList tags={skill.tags} />
                    </Section>
                )}

                {(skill.source_repo || meta.homepage) && (
                    <Section title={t('skillsDetail.links', { defaultValue: 'Links' })}>
                        <div className="space-y-1">
                            {skill.source_repo && (
                                <>
                                    <LinkRow
                                        icon={<Box size={14} />}
                                        label={`${skill.source_repo.owner}/${skill.source_repo.repo}`}
                                        url={`https://github.com/${skill.source_repo.owner}/${skill.source_repo.repo}`}
                                    />
                                    {skill.source_repo.path && (
                                        <div className="text-[11px] text-text-secondary font-mono ps-2 break-all" title={skill.source_repo.path}>
                                            {t('skillsDetail.repoPath', { defaultValue: 'Path' })}: {skill.source_repo.path}
                                        </div>
                                    )}
                                    {skill.source_repo.sha && (
                                        <div className="text-[11px] text-text-secondary font-mono ps-2 break-all" title={skill.source_repo.sha}>
                                            {t('skillsDetail.repoSha', { defaultValue: 'Commit' })}: {skill.source_repo.sha.slice(0, 12)}
                                        </div>
                                    )}
                                </>
                            )}
                            {meta.homepage && (
                                <LinkRow icon={<ExternalLink size={14} />} label={t('skillsDetail.homepage', { defaultValue: 'Homepage' })} url={meta.homepage} />
                            )}
                        </div>
                    </Section>
                )}

                {skill.license && skill.license.name && skill.license.name !== 'Unknown' && (
                    <Section title={t('skillsDetail.license', { defaultValue: 'License' })}>
                        <div className="space-y-1 text-xs">
                            <Fact label={t('skillsDetail.licenseName', { defaultValue: 'Name' })} className="font-mono text-text">{skill.license.name}</Fact>
                            <Fact label={t('skillsDetail.licenseType', { defaultValue: 'Type' })}>{skill.license.type}</Fact>
                            <Fact
                                label={t('skillsDetail.commercialUse', { defaultValue: 'Commercial use' })}
                                className={commercial === null ? 'text-text-secondary' : commercial ? 'text-emerald-600 font-medium' : 'text-amber-600 font-medium'}
                            >
                                {commercial === null ? t('common.unknown', { defaultValue: 'Unknown' }) : commercial ? t('common.allowed', { defaultValue: 'Allowed' }) : t('common.notAllowed', { defaultValue: 'Not allowed' })}
                            </Fact>
                            {skill.license.url && (
                                <button
                                    onClick={() => openExternalUrl(skill.license!.url!)}
                                    className="inline-flex items-center gap-1 text-purple-600 dark:text-purple-300 hover:underline mt-1"
                                >
                                    {t('skillsDetail.viewLicense', { defaultValue: 'View terms' })} <ExternalLink size={10} />
                                </button>
                            )}
                        </div>
                    </Section>
                )}

                <Section title={t('skillsDetail.sources', { defaultValue: 'Sources' })}>
                    <SourceBadges entity={skill} />
                    <LastConfirmed kind="skills" record={skill} />
                </Section>

                {skill.updated_at && (
                    <Section title={t('skillsDetail.timestamps', { defaultValue: 'Updated' })}>
                        <div className="text-xs text-text-secondary">
                            {fmtDate(skill.updated_at)}
                        </div>
                    </Section>
                )}
            </div>
        </DetailShell>
    );
}

function RequirementRow({ icon, label, items, highlight }: { icon: ReactNode; label: string; items: string[]; highlight?: boolean }) {
    return (
        <div className="flex items-start gap-2">
            <span className={`mt-0.5 ${highlight ? 'text-amber-600 dark:text-amber-300' : 'text-text-secondary'}`}>{icon}</span>
            <div className="flex-1 min-w-0">
                <div className={`text-[11px] uppercase tracking-wide ${highlight ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-text-secondary'}`}>
                    {label}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-1">
                    {items.map((item, i) => (
                        <span
                            key={i}
                            className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${highlight
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-bg-input text-text-secondary'
                                }`}
                        >
                            {item}
                        </span>
                    ))}
                </div>
            </div>
        </div>
    );
}
