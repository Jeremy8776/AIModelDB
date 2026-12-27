/**
 * Status of the Ollama service for the Settings screen.
 *
 * A successful check also saves the list of installed models, which the picker reads. The
 * check runs whenever Ollama is switched on or its address changes, and on demand. Any
 * failure reads as 'down'. Only the newest check may report: an older one can be about
 * another address.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSettings } from '../../../context/SettingsContext';
import { patchApiProvider } from '../../../context/settingsStorage';
import { buildModelListRequest, extractModels, normalizeModelList } from './modelFetch';
import { DEFAULT_OLLAMA_URL } from './providers';

export type OllamaStatusState = ReturnType<typeof useOllamaStatus>;

export function useOllamaStatus() {
  const { settings, saveSettings } = useSettings();
  const [ollamaStatus, setOllamaStatus] = useState<'unknown' | 'checking' | 'running' | 'down'>('unknown');
  const [ollamaModelCount, setOllamaModelCount] = useState<number>(0);
  const newestCheck = useRef(0);

  const checkOllamaStatus = useCallback(async (baseUrl: string) => {
    const check = ++newestCheck.current;
    setOllamaStatus('checking');
    try {
      const result = await window.electronAPI?.proxyRequest?.({ url: buildModelListRequest('ollama', baseUrl, undefined).url, method: 'GET' });
      if (check !== newestCheck.current) return;
      if (!result?.success) {
        setOllamaStatus('down');
        return;
      }
      const cachedModels = normalizeModelList(extractModels('ollama', result.data ?? {}));
      setOllamaStatus('running');
      setOllamaModelCount(cachedModels.length);
      await saveSettings(patchApiProvider('ollama', { cachedModels }));
    } catch (e) {
      if (check !== newestCheck.current) return;
      console.error('Ollama check failed:', e);
      setOllamaStatus('down');
    }
  }, [saveSettings]);

  const enabled = settings.apiConfig?.ollama?.enabled;
  const baseUrl = settings.apiConfig?.ollama?.baseUrl || DEFAULT_OLLAMA_URL;
  useEffect(() => {
    if (enabled) void checkOllamaStatus(baseUrl);
  }, [enabled, baseUrl, checkOllamaStatus]);

  return { ollamaStatus, setOllamaStatus, ollamaModelCount, setOllamaModelCount, checkOllamaStatus };
}
