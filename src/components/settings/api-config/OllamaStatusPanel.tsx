/**
 * Setup help inside the Ollama provider card: service status, a re-check
 * button, and what to do when Ollama is missing or has no models yet.
 * The two "simulate" buttons only exist in development builds.
 */
import { useTranslation } from 'react-i18next';
import { RefreshCw, CheckCircle, AlertCircle, Download } from 'lucide-react';
import { OllamaStatusState } from './useOllamaStatus';

interface OllamaStatusPanelProps {
  ollama: OllamaStatusState;
  /** Address to check: the saved base URL, or the local default. */
  baseUrl: string;
}

export function OllamaStatusPanel({ ollama, baseUrl }: OllamaStatusPanelProps) {
  const { t } = useTranslation();
  const { ollamaStatus, setOllamaStatus, ollamaModelCount, setOllamaModelCount, checkOllamaStatus } = ollama;

  return (
    <div className="bg-zinc-900/50 rounded-lg p-3 border border-zinc-800">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-zinc-300">{t('settings.apiConfig.ollama.serviceStatus')}</span>
        <div className="flex items-center gap-2">
          {ollamaStatus === 'checking' && <span className="text-xs text-yellow-500 animate-pulse">{t('settings.apiConfig.ollama.checking')}</span>}
          {ollamaStatus === 'running' && <span className="flex items-center gap-1 text-xs text-green-400"><CheckCircle size={12} /> {t('settings.apiConfig.ollama.running')}</span>}
          {ollamaStatus === 'down' && <span className="flex items-center gap-1 text-xs text-red-400"><AlertCircle size={12} /> {t('settings.apiConfig.ollama.down')}</span>}
          <button
            onClick={() => checkOllamaStatus(baseUrl)}
            className="p-1 hover:bg-zinc-700 rounded text-zinc-400"
            title={t('settings.apiConfig.ollama.checkAgain')}
          >
            <RefreshCw size={12} className={ollamaStatus === 'checking' ? 'animate-spin' : ''} />
          </button>
          {/* Debug / verification tools - Only in DEV */}
          {import.meta.env.DEV && (
            <div className="flex border-s border-zinc-700 ps-2 ms-1 gap-1">
              <button
                onClick={() => setOllamaStatus('down')}
                className="text-[10px] px-1.5 py-0.5 bg-zinc-800 text-zinc-500 hover:text-zinc-300 rounded"
                title="Debug: Simulate 'Not Installed' state"
              >
                {t('settings.apiConfig.ollama.debug.simMissing')}
              </button>
              <button
                onClick={() => { setOllamaStatus('running'); setOllamaModelCount(0); }}
                className="text-[10px] px-1.5 py-0.5 bg-zinc-800 text-zinc-500 hover:text-zinc-300 rounded"
                title="Debug: Simulate 'No Models' state"
              >
                {t('settings.apiConfig.ollama.debug.simEmpty')}
              </button>
            </div>
          )}
        </div>
      </div>

      {ollamaStatus === 'down' && (
        <div className="text-sm text-zinc-400 mb-2 p-2 bg-red-900/10 border border-red-900/30 rounded">
          <p className="mb-2">{t('settings.apiConfig.ollama.notRunning')}</p>
          <button
            onClick={() => window.electronAPI?.openExternal('https://ollama.com/download')}
            className="text-xs bg-red-600 hover:bg-red-500 text-white px-3 py-1.5 rounded transition-colors inline-flex items-center gap-1"
          >
            {t('settings.apiConfig.ollama.downloadInstaller')} <Download size={12} />
          </button>
          <p className="mt-2 text-xs opacity-70">{t('settings.apiConfig.ollama.installHint')}</p>
        </div>
      )}

      {ollamaStatus === 'running' && ollamaModelCount === 0 && (
        <div className="text-sm text-zinc-400 mb-2 p-2 bg-yellow-900/10 border border-yellow-900/30 rounded">
          <p className="mb-2 text-yellow-500">{t('settings.apiConfig.ollama.noModels')}</p>
          <p className="text-xs mb-2">{t('settings.apiConfig.ollama.noModelsHint')}</p>
          <div className="bg-black/50 p-2 rounded border border-zinc-700 font-mono text-xs select-all text-zinc-300 mb-2">
            ollama pull llama3
          </div>
          <p className="text-xs opacity-70">{t('settings.apiConfig.ollama.copyCommandHint')}</p>
        </div>
      )}

      {ollamaStatus === 'running' && ollamaModelCount > 0 && (
        <div className="flex items-center gap-1 text-xs text-green-500/80 mb-2">
          <CheckCircle size={12} /> {t('settings.apiConfig.ollama.connected', { count: ollamaModelCount })}
        </div>
      )}
    </div>
  );
}
