/**
 * Status of the local Ollama service for the Settings screen.
 *
 * A successful check also refreshes the Ollama model list, both in the
 * picker (`setFetchedModels`) and in saved settings. The check runs once
 * whenever Ollama is switched on, and on demand. Any failure reads as 'down'.
 */
import React, { useEffect, useState } from 'react';
import { useSettings } from '../../../context/SettingsContext';
import { DEFAULT_OLLAMA_URL, ModelOption } from './providers';

export type OllamaStatusState = ReturnType<typeof useOllamaStatus>;

export function useOllamaStatus(
  setFetchedModels: React.Dispatch<React.SetStateAction<Record<string, ModelOption[]>>>,
) {
  const { settings, saveSettings } = useSettings();
  const [ollamaStatus, setOllamaStatus] = useState<'unknown' | 'checking' | 'running' | 'down'>('unknown');
  const [ollamaModelCount, setOllamaModelCount] = useState<number>(0);

  const checkOllamaStatus = async (baseUrl: string) => {
    setOllamaStatus('checking');
    try {
      // Clean URL
      const cleanUrl = baseUrl.replace(/\/$/, '');
      const result = await window.electronAPI?.proxyRequest?.({
        url: `${cleanUrl}/api/tags`,
        method: 'GET'
      });

      if (result?.success) {
        setOllamaStatus('running');
        setOllamaModelCount(result.data.models?.length || 0);
        // Also update cached models list
        if (result.data.models) {
          const modelList = result.data.models.map((m: any) => ({
            value: m.name,
            label: m.name
          }));
          setFetchedModels(prev => ({ ...prev, ollama: modelList }));

          // Update settings cache too
          const oldConfig = settings.apiConfig?.ollama || {};
          saveSettings({
            apiConfig: {
              ...settings.apiConfig,
              ollama: {
                ...oldConfig,
                cachedModels: modelList
              }
            }
          });
        }
      } else {
        setOllamaStatus('down');
      }
    } catch (e) {
      console.error('Ollama check failed:', e);
      setOllamaStatus('down');
    }
  };

  // Effect to auto-check Ollama if enabled
  useEffect(() => {
    if (settings.apiConfig?.ollama?.enabled) {
      checkOllamaStatus(settings.apiConfig.ollama.baseUrl || DEFAULT_OLLAMA_URL);
    }
  }, [settings.apiConfig?.ollama?.enabled]);

  return { ollamaStatus, setOllamaStatus, ollamaModelCount, setOllamaModelCount, checkOllamaStatus };
}
