/**
 * Pure helpers for the onboarding wizard. No React, no settings access, so
 * they can be tested on their own.
 */
import { ApiDir } from '../../types';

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

/**
 * The apiConfig the wizard saves on completion.
 *
 * Invariants:
 *  - the Ollama entry is always written (enabled or not) and always points at
 *    the local default address;
 *  - a provider with a non-empty key is enabled and keeps its other fields;
 *  - a provider with an empty key is left exactly as it was.
 */
export function buildOnboardingApiConfig(
    existing: ApiDir | undefined,
    choices: { enableOllama: boolean; ollamaModel: string; llmApiKeys: Record<string, string> },
): ApiDir {
    const updated: ApiDir = {
        ...existing,
        ollama: {
            ...existing?.ollama,
            enabled: choices.enableOllama,
            isLocal: true,
            baseUrl: 'http://127.0.0.1:11434',
            model: choices.ollamaModel,
            protocol: 'ollama' as const,
            name: 'Ollama (Local)'
        } as ApiDir[string]
    };

    Object.entries(choices.llmApiKeys).forEach(([provider, apiKey]) => {
        if (apiKey) {
            updated[provider] = {
                ...(updated[provider] || {}),
                apiKey,
                enabled: true,
            };
        }
    });

    return updated;
}
