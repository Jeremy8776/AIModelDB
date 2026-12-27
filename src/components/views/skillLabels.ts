/** Translated names for the fixed values a skill record can hold. An unknown value shows as it is. */
import type { TFunction } from 'i18next';
import type { Skill, SkillOrigin, SkillType } from '../../types';

export const skillTypeLabels = (t: TFunction): Record<SkillType, string> => ({
    skill: t('skillTypes.skill', { defaultValue: 'Skill' }),
    plugin: t('skillTypes.plugin', { defaultValue: 'Plugin' }),
    rule: t('skillTypes.rule', { defaultValue: 'Rule' }),
    prompt: t('skillTypes.prompt', { defaultValue: 'Prompt' }),
    recipe: t('skillTypes.recipe', { defaultValue: 'Recipe' }),
    app: t('skillTypes.app', { defaultValue: 'App' }),
});

export const skillOriginLabels = (t: TFunction): Record<SkillOrigin, string> => ({
    'anthropic-official': t('skillOrigins.anthropicOfficial', { defaultValue: 'Anthropic official' }),
    'cowork-official': t('skillOrigins.coworkOfficial', { defaultValue: 'Cowork official' }),
    'agentskills-spec': t('skillOrigins.agentskillsSpec', { defaultValue: 'AgentSkills spec' }),
    'community-curated': t('skillOrigins.communityCurated', { defaultValue: 'Community curated' }),
    'open-submission': t('skillOrigins.openSubmission', { defaultValue: 'Open submission' }),
    'third-party': t('skillOrigins.thirdParty', { defaultValue: 'Third party' }),
});

const redistributionLabels = (t: TFunction): Record<Skill['redistributable'], string> => ({
    yes: t('common.yes', { defaultValue: 'Yes' }),
    'metadata-only': t('skillsDetail.metadataOnly', { defaultValue: 'Metadata only' }),
    no: t('common.no', { defaultValue: 'No' }),
});

export const skillTypeLabel = (t: TFunction, skill: Skill): string => skillTypeLabels(t)[skill.type] ?? skill.type;
export const skillOriginLabel = (t: TFunction, skill: Skill): string => skillOriginLabels(t)[skill.origin] ?? skill.origin;
export const redistributionLabel = (t: TFunction, skill: Skill): string => redistributionLabels(t)[skill.redistributable] ?? skill.redistributable;
