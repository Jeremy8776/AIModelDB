/**
 * Reads and changes the source choices of the onboarding wizard by category.
 *
 * Invariants:
 *  - Sources that are not selectable ("planned") can never be ticked.
 *  - Nothing is saved here; the wizard writes the choices on completion.
 */
import { useMemo } from 'react';
import type { TFunction } from 'i18next';
import type { Settings } from '../../context/SettingsContext';
import { DisplayEntitySource, EntitySourceCategory, getSourcesForSurface } from '../../services/sources/entitySources';
import { isMissingKey } from '../settings/data-sources/sourceKeys';
import type { WizardChoices } from './onboardingLogic';

const FIELD = { models: 'dataSources', mcp: 'mcpSources', skills: 'skillSources' } as const satisfies Record<EntitySourceCategory, keyof WizardChoices>;

export type OnboardingSources = ReturnType<typeof useOnboardingSources>;

export function useOnboardingSources(
    choices: WizardChoices,
    change: (update: (choices: WizardChoices) => Partial<WizardChoices>) => void,
    settings: Settings,
    t: TFunction,
) {
    const catalog = useMemo(() => ({
        models: getSourcesForSurface('onboarding', 'models')
            .map(source => ({ ...source, description: t(`onboarding.sourceDescs.${source.key}`, { defaultValue: source.description }) })),
        mcp: getSourcesForSurface('onboarding', 'mcp'),
        skills: getSourcesForSurface('onboarding', 'skills'),
    }), [t]);

    const isSelected = (category: EntitySourceCategory, source: DisplayEntitySource): boolean =>
        source.isSelectable && Boolean(choices[FIELD[category]][source.key]);

    const setSources = (category: EntitySourceCategory, sources: DisplayEntitySource[], value: boolean) => change(current => ({
        [FIELD[category]]: {
            ...current[FIELD[category]],
            ...Object.fromEntries(sources.filter(source => source.isSelectable).map(source => [source.key, value])),
        },
    }));

    /** Counts the keys typed in the wizard as well as the saved ones. */
    const needsKey = (category: EntitySourceCategory, source: DisplayEntitySource): boolean => source.isSelectable && isMissingKey(category, source.key, {
        apiConfig: Object.fromEntries(Object.entries(choices.llmApiKeys).map(([key, apiKey]) => [key, { enabled: false, apiKey }])),
        artificialAnalysisApiKey: choices.artificialAnalysisApiKey,
        gitHubToken: choices.gitHubToken,
        glamaApiKey: settings.glamaApiKey,
        replicateApiKey: settings.replicateApiKey,
        bedrockApiKey: settings.bedrockApiKey,
    });

    return {
        getSources: (category: EntitySourceCategory): DisplayEntitySource[] => catalog[category],
        getSelected: (category: EntitySourceCategory) => catalog[category].filter(source => isSelected(category, source)),
        title: (category: EntitySourceCategory): string => ({
            models: t('entityTabs.models', { defaultValue: 'Models' }),
            mcp: t('entityTabs.mcp', { defaultValue: 'MCP Servers' }),
            skills: t('entityTabs.skills', { defaultValue: 'Skills' }),
        })[category],
        isSelected,
        needsKey,
        setSources,
    };
}
