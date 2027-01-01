/**
 * Pure helpers for the onboarding wizard. No React, no settings access, so
 * they can be tested on their own.
 */
import { LATEST_CONFIG_VERSION, type Settings } from '../../context/settingsDefaults';
import { getSourcesForSurface, type EntitySourceCategory } from '../../services/sources/entitySources';
import type { ApiDir, ProviderCfg } from '../../types';

/**
 * Display order for the source cards: selectable sources first, then (among
 * selectable ones) the enabled ones, then by label. Returns a new array.
 */
export function sortOnboardingSources<T extends { isSelectable: boolean; label: string }>(
    sources: T[],
    isSelected: (source: T) => boolean,
): T[] {
    return [...sources].sort((a, b) => {
        if (a.isSelectable !== b.isSelectable) {
            return a.isSelectable ? -1 : 1;
        }
        if (a.isSelectable && b.isSelectable) {
            const aEnabled = isSelected(a);
            const bEnabled = isSelected(b);
            if (aEnabled !== bEnabled) {
                return aEnabled ? -1 : 1;
            }
        }
        return a.label.localeCompare(b.label);
    });
}

/** Everything the user can set in the wizard. */
export interface WizardChoices {
    /** Model sources, plus `localDiscovery`. */
    dataSources: Record<string, boolean>;
    mcpSources: Record<string, boolean>;
    skillSources: Record<string, boolean>;
    artificialAnalysisApiKey: string;
    gitHubToken: string;
    /** Provider key -> API key. */
    llmApiKeys: Record<string, string>;
    aiDiscoveryEnabled: boolean;
    translateWithGoogle: boolean;
    ollamaEnabled: boolean;
    ollamaModel: string;
}

function savedSources(category: EntitySourceCategory, saved: Record<string, boolean> | undefined): Record<string, boolean> {
    return Object.fromEntries(getSourcesForSurface('onboarding', category)
        .filter(source => source.isSelectable)
        .map(source => [source.key, saved?.[source.key] ?? !source.startsOff]));
}

/** The choices as they are saved now. */
export function choicesFromSettings(settings: Settings): WizardChoices {
    return {
        dataSources: { ...savedSources('models', settings.dataSources), localDiscovery: settings.dataSources?.localDiscovery ?? true },
        mcpSources: savedSources('mcp', settings.mcpSources),
        skillSources: savedSources('skills', settings.skillSources),
        artificialAnalysisApiKey: settings.artificialAnalysisApiKey || '',
        gitHubToken: settings.gitHubToken || '',
        llmApiKeys: Object.fromEntries(Object.entries(settings.apiConfig ?? {}).map(([key, config]) => [key, config?.apiKey || ''])),
        aiDiscoveryEnabled: settings.aiDiscoveryEnabled ?? false,
        translateWithGoogle: settings.translateWithGoogle,
        ollamaEnabled: settings.apiConfig?.ollama?.enabled ?? false,
        ollamaModel: settings.apiConfig?.ollama?.model || '',
    };
}

/** What the wizard shows first: the saved choices, with Ollama suggested to a user who never finished a setup. */
export function startingChoices(settings: Settings): WizardChoices {
    const saved = choicesFromSettings(settings);
    return settings.configVersion >= LATEST_CONFIG_VERSION ? saved : { ...saved, ollamaEnabled: true };
}

const changed = <T,>(before: Record<string, T>, after: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(after).filter(([key, value]) => value !== before[key]));

/**
 * The settings to save when the wizard is finished.
 *
 * Invariants:
 *  - only what differs from `saved` is written, so a setting the user did not touch, or that
 *    changed elsewhere in the meantime, stays as it is;
 *  - a new API key switches its provider on; a key that was already there switches nothing;
 *  - the address and the other fields of a provider are kept.
 */
export function buildWizardChanges(saved: WizardChoices, choices: WizardChoices): (current: Settings) => Partial<Settings> {
    return current => {
        const providers: Record<string, Partial<ProviderCfg>> = {};
        for (const [key, typed] of Object.entries(changed(saved.llmApiKeys, choices.llmApiKeys))) {
            const apiKey = typed.trim();
            if (apiKey !== (saved.llmApiKeys[key] ?? '')) providers[key] = apiKey ? { apiKey, enabled: true } : { apiKey };
        }
        const ollama: Partial<ProviderCfg> = {
            ...(choices.ollamaEnabled !== saved.ollamaEnabled && { enabled: choices.ollamaEnabled }),
            ...(choices.ollamaModel !== saved.ollamaModel && { model: choices.ollamaModel }),
        };
        if (Object.keys(ollama).length > 0) providers.ollama = { ...providers.ollama, ...ollama };

        const apiConfig: ApiDir = Object.fromEntries(Object.entries(providers).map(
            ([key, patch]) => [key, { ...(current.apiConfig?.[key] ?? { enabled: false }), ...patch }]
        ));
        return {
            configVersion: LATEST_CONFIG_VERSION,
            dataSources: { ...current.dataSources, ...changed(saved.dataSources, choices.dataSources) },
            mcpSources: { ...current.mcpSources, ...changed(saved.mcpSources, choices.mcpSources) },
            skillSources: { ...current.skillSources, ...changed(saved.skillSources, choices.skillSources) },
            apiConfig: { ...current.apiConfig, ...apiConfig },
            ...(choices.artificialAnalysisApiKey !== saved.artificialAnalysisApiKey && { artificialAnalysisApiKey: choices.artificialAnalysisApiKey.trim() }),
            ...(choices.gitHubToken !== saved.gitHubToken && { gitHubToken: choices.gitHubToken.trim() }),
            ...(choices.translateWithGoogle !== saved.translateWithGoogle && { translateWithGoogle: choices.translateWithGoogle }),
            ...(choices.aiDiscoveryEnabled !== saved.aiDiscoveryEnabled && { aiDiscoveryEnabled: choices.aiDiscoveryEnabled }),
        };
    };
}
