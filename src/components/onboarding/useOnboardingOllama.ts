/**
 * Checks the Ollama service for the onboarding wizard, at the saved address or the default one.
 *
 * The check runs each time `active` turns true (the wizard is on the Local AI step) and on
 * demand through `check`. `onFound` receives the installed models. Any failure reads as 'down'.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type OllamaStatus = 'unknown' | 'checking' | 'running' | 'down';

export type OnboardingOllama = ReturnType<typeof useOnboardingOllama>;

interface InstalledModel {
    name: string;
    details?: { parameter_size?: string };
}

export function useOnboardingOllama(active: boolean, baseUrl: string, onFound: (modelNames: string[]) => void) {
    const [status, setStatus] = useState<OllamaStatus>('unknown');
    const [models, setModels] = useState<InstalledModel[]>([]);
    const onFoundRef = useRef(onFound);
    useEffect(() => { onFoundRef.current = onFound; });

    const check = useCallback(async () => {
        setStatus('checking');
        try {
            const result = await window.electronAPI?.proxyRequest?.({ url: `${baseUrl.replace(/\/+$/, '')}/api/tags`, method: 'GET' });
            if (!result?.success) {
                setStatus('down');
                return;
            }
            const found: InstalledModel[] = Array.isArray(result.data?.models) ? result.data.models : [];
            setStatus('running');
            setModels(found);
            onFoundRef.current(found.map(model => model.name));
        } catch (e) {
            console.error('Ollama check failed:', e);
            setStatus('down');
        }
    }, [baseUrl]);

    useEffect(() => {
        if (active) void check();
    }, [active, check]);

    return { status, models, check };
}
