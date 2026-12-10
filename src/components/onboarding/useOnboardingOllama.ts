/**
 * Checks the local Ollama service for the onboarding wizard.
 *
 * The check runs each time `active` turns true (the wizard is open on the
 * Local AI step) and on demand through `check`. The first model found is
 * preselected unless one is already chosen. Any failure reads as 'down'.
 */
import { useEffect, useState } from 'react';

export type OllamaStatus = 'unknown' | 'checking' | 'running' | 'down';

export type OnboardingOllama = ReturnType<typeof useOnboardingOllama>;

export function useOnboardingOllama(active: boolean) {
    const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus>('unknown');
    const [ollamaModelCount, setOllamaModelCount] = useState<number>(0);
    const [ollamaModels, setOllamaModels] = useState<any[]>([]);
    const [selectedOllamaModel, setSelectedOllamaModel] = useState<string>('');

    const checkOllamaStatus = async () => {
        setOllamaStatus('checking');
        try {
            const result = await window.electronAPI?.proxyRequest?.({
                url: 'http://127.0.0.1:11434/api/tags',
                method: 'GET'
            });

            if (result?.success) {
                setOllamaStatus('running');
                const models = result.data.models || [];
                setOllamaModelCount(models.length);
                setOllamaModels(models);
                if (models.length > 0 && !selectedOllamaModel) {
                    setSelectedOllamaModel(models[0].name);
                }
            } else {
                setOllamaStatus('down');
            }
        } catch (e) {
            console.error('Ollama check failed:', e);
            setOllamaStatus('down');
        }
    };

    useEffect(() => {
        if (active) {
            checkOllamaStatus();
        }
    }, [active]);

    return {
        status: ollamaStatus,
        modelCount: ollamaModelCount,
        models: ollamaModels,
        selectedModel: selectedOllamaModel,
        setSelectedModel: setSelectedOllamaModel,
        check: checkOllamaStatus,
    };
}
