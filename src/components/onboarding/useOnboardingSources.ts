/**
 * Source selection state for the onboarding wizard: which model, MCP and skill
 * sources are ticked, plus the helpers the Sources step uses to read and
 * change them by category.
 *
 * Invariants:
 *  - Selections start from the saved settings and default to on.
 *  - Sources that are not selectable ("planned") can never be ticked.
 *  - Nothing is saved here; the wizard writes the selections on completion.
 */
import { useMemo, useState } from 'react';
import type { TFunction } from 'i18next';
import { Settings } from '../../context/SettingsContext';
import {
    DisplayEntitySource,
    EntitySourceCategory,
    getSourcesForSurface,
} from '../../services/sources/entitySources';

/** A model source card, with the API key details the API Keys step needs. */
export interface OnboardingModelSource extends DisplayEntitySource {
    requiresKey: boolean;
    keyUrl?: string;
}

export type OnboardingSources = ReturnType<typeof useOnboardingSources>;

export function useOnboardingSources(settings: Settings, t: TFunction) {
    const [selectedSources, setSelectedSources] = useState<Record<string, boolean>>(() => ({
        huggingface: settings?.dataSources?.huggingface ?? true,
        github: settings?.dataSources?.github ?? true,
        artificialanalysis: settings?.dataSources?.artificialanalysis ?? true,
        civitai: settings?.dataSources?.civitai ?? true,
        openmodeldb: settings?.dataSources?.openmodeldb ?? true,
        civitasbay: settings?.dataSources?.civitasbay ?? true,
        ollamaLibrary: settings?.dataSources?.ollamaLibrary ?? true,
        apiDiscovery: settings?.dataSources?.apiDiscovery ?? true,
        localDiscovery: settings?.dataSources?.localDiscovery ?? true,
    }));

    // MCP + Skill registries default to the wired "available" sources.
    const [selectedMcpSources, setSelectedMcpSources] = useState<Record<string, boolean>>(() => {
        const m: Record<string, boolean> = {};
        getSourcesForSurface('onboarding', 'mcp').filter(s => s.isSelectable).forEach(s => { m[s.key] = settings?.mcpSources?.[s.key] ?? true; });
        return m;
    });
    const [selectedSkillSources, setSelectedSkillSources] = useState<Record<string, boolean>>(() => {
        const m: Record<string, boolean> = {};
        getSourcesForSurface('onboarding', 'skills').filter(s => s.isSelectable).forEach(s => { m[s.key] = settings?.skillSources?.[s.key] ?? true; });
        return m;
    });
    const toggleSource = (key: string) => {
        setSelectedSources(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const dataSources: OnboardingModelSource[] = useMemo(() => getSourcesForSurface('onboarding', 'models')
        .map(source => ({
            ...source,
            description: t(`onboarding.sourceDescs.${source.key}`, { defaultValue: source.description }),
            requiresKey: source.key === 'github' || source.key === 'artificialanalysis',
            keyUrl: source.key === 'github'
                ? 'https://github.com/settings/tokens'
                : source.key === 'artificialanalysis'
                    ? 'https://artificialanalysis.ai/documentation'
                    : undefined,
        })), [t]);
    const onboardingMcpSources = useMemo(() => getSourcesForSurface('onboarding', 'mcp'), []);
    const onboardingSkillSources = useMemo(() => getSourcesForSurface('onboarding', 'skills'), []);

    const getOnboardingSources = (category: EntitySourceCategory): DisplayEntitySource[] => {
        if (category === 'models') return dataSources;
        if (category === 'mcp') return onboardingMcpSources;
        return onboardingSkillSources;
    };

    const getSourceCategoryTitle = (category: EntitySourceCategory): string => {
        if (category === 'models') return t('entityTabs.models', { defaultValue: 'Models' });
        if (category === 'mcp') return t('entityTabs.mcp', { defaultValue: 'MCP Servers' });
        return t('entityTabs.skills', { defaultValue: 'Skills' });
    };

    const isOnboardingSourceSelected = (category: EntitySourceCategory, source: DisplayEntitySource): boolean => {
        if (!source.isSelectable) return false;
        if (category === 'models') return Boolean(selectedSources[source.key]);
        if (category === 'mcp') return Boolean(selectedMcpSources[source.key]);
        return Boolean(selectedSkillSources[source.key]);
    };

    const toggleOnboardingSource = (category: EntitySourceCategory, source: DisplayEntitySource) => {
        if (!source.isSelectable) return;
        if (category === 'models') {
            toggleSource(source.key);
        } else if (category === 'mcp') {
            setSelectedMcpSources(prev => ({ ...prev, [source.key]: !prev[source.key] }));
        } else {
            setSelectedSkillSources(prev => ({ ...prev, [source.key]: !prev[source.key] }));
        }
    };

    /**
     * Bulk-select / deselect every *available* source in the current onboarding
     * category. Planned sources stay disabled. Mirrors the Settings panel
     * behavior so users see the same controls in both surfaces.
     */
    const setAllOnboardingSources = (category: EntitySourceCategory, value: boolean) => {
        const selectableKeys = getOnboardingSources(category)
            .filter(source => source.isSelectable)
            .map(source => source.key);
        if (selectableKeys.length === 0) return;

        if (category === 'models') {
            // models uses the parent toggleSource() per-key — flip each that's
            // not already in the target state so we don't fight optimistic UI.
            selectableKeys.forEach(key => {
                if (Boolean(selectedSources[key]) !== value) toggleSource(key);
            });
        } else if (category === 'mcp') {
            setSelectedMcpSources(prev => {
                const next = { ...prev };
                selectableKeys.forEach(key => { next[key] = value; });
                return next;
            });
        } else {
            setSelectedSkillSources(prev => {
                const next = { ...prev };
                selectableKeys.forEach(key => { next[key] = value; });
                return next;
            });
        }
    };

    const allOnboardingSourcesAre = (category: EntitySourceCategory, value: boolean): boolean => {
        const selectable = getOnboardingSources(category).filter(s => s.isSelectable);
        if (selectable.length === 0) return true;
        return selectable.every(s => isOnboardingSourceSelected(category, s) === value);
    };

    return {
        selectedSources,
        selectedMcpSources,
        selectedSkillSources,
        dataSources,
        onboardingMcpSources,
        onboardingSkillSources,
        toggleSource,
        getOnboardingSources,
        getSourceCategoryTitle,
        isOnboardingSourceSelected,
        toggleOnboardingSource,
        setAllOnboardingSources,
        allOnboardingSourcesAre,
    };
}
