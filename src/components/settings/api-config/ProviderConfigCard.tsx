/**
 * One provider card in Settings > API configuration: enable toggle, API key
 * (verified before it is saved), model picker with refresh, and base URL.
 * The Ollama card also shows the local service status.
 *
 * Field edits other than the API key save straight to settings.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, RefreshCw, CheckCircle, AlertCircle, Check } from 'lucide-react';
import { useSettings } from '../../../context/SettingsContext';
import { ThemedSelect } from '../../ThemedSelect';
import { ApiProviderInfo, DEFAULT_OLLAMA_URL } from './providers';
import { ProviderModels } from './useProviderModels';
import { OllamaStatusState } from './useOllamaStatus';
import { OllamaStatusPanel } from './OllamaStatusPanel';
import { BG_CARD as bgCard, BG_INPUT as bgInput } from './styles';

interface ProviderConfigCardProps {
  provider: ApiProviderInfo;
  models: ProviderModels;
  ollama: OllamaStatusState;
}

export function ProviderConfigCard({ provider, models, ollama }: ProviderConfigCardProps) {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();
  const { fetchingModels, fetchError, fetchedModels, localApiKeys, fetchModels, handleApiKeyChange, handleSaveApiKey } = models;
  const [showKey, setShowKey] = useState(false);

  const handleDeleteCustomProvider = (key: string) => {
    const newConfig = { ...settings.apiConfig };
    delete newConfig[key];
    saveSettings({ apiConfig: newConfig });
  };

  const updateApiConfig = (provider: string, field: string, value: any) => {
    saveSettings({
      apiConfig: {
        ...settings.apiConfig,
        [provider]: {
          ...settings.apiConfig?.[provider as keyof typeof settings.apiConfig],
          [field]: value
        }
      }
    });
  };

  const config = settings.apiConfig?.[provider.key as keyof typeof settings.apiConfig];
  const isEnabled = config?.enabled ?? false;
  const modelsList = fetchedModels[provider.key] || provider.models;
  const isCustom = (config as any)?.isCustom;
  const protocol = (config as any)?.protocol || 'openai';

  return (
    <div className={`rounded-xl border p-4 ${bgCard}`}>
      <div className="flex items-center justify-between mb-4">
        <label
          htmlFor={`enable-${provider.key}`}
          className="flex items-center gap-3 cursor-pointer flex-1 select-none group"
        >
          <div className="relative flex items-center justify-center">
            <input
              type="checkbox"
              id={`enable-${provider.key}`}
              checked={isEnabled}
              onChange={(e) => updateApiConfig(provider.key, 'enabled', e.target.checked)}
              className="sr-only"
            />
            <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${isEnabled
              ? 'bg-accent border-accent'
              : 'border-zinc-600 group-hover:border-zinc-500'
              }`}>
              {isEnabled && <Check size={14} strokeWidth={3} className="text-white" />}
            </div>
          </div>
          <div>
            <h4 className={`font-medium text-lg transition-colors ${isEnabled ? 'text-white' : 'text-zinc-400'}`}>
              {provider.name}
              {isCustom && <span className="ml-2 text-xs bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded">{t('settings.apiConfig.provider.custom')}</span>}
              {provider.isLocal && <span className="ml-2 text-xs bg-green-900/40 text-green-400 border border-green-800 px-2 py-0.5 rounded font-mono">{t('settings.apiConfig.provider.runLocally')}</span>}
            </h4>
            {isCustom && <div className="text-xs text-zinc-500 uppercase tracking-wider font-bold mt-0.5">{protocol}</div>}
          </div>
        </label>
        {isCustom && (
          <button
            onClick={() => handleDeleteCustomProvider(provider.key)}
            className="text-red-500 hover:text-red-400 text-sm px-3 py-1"
          >
            {t('settings.apiConfig.provider.delete')}
          </button>
        )}
      </div>

      {isEnabled && (
        <div className="space-y-4">


            {provider.isLocal && (
              <OllamaStatusPanel ollama={ollama} baseUrl={config?.baseUrl || DEFAULT_OLLAMA_URL} />
            )}


          {/* ... API Key input ... */}
          <div>
            <label className="block text-sm font-medium mb-2">
              {t('settings.apiConfig.fields.apiKey')}
              {protocol === 'ollama' && <span className="text-zinc-500 font-normal ml-2">{t('settings.apiConfig.fields.optionalForOllama')}</span>}
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={localApiKeys[provider.key] !== undefined ? localApiKeys[provider.key] : (config?.apiKey || '')}
                onChange={(e) => handleApiKeyChange(provider.key, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveApiKey(provider.key);
                }}
                placeholder={t('settings.apiConfig.fields.enterApiKey', { name: provider.name })}
                className={`w-full rounded-lg border ${bgInput} px-3 py-2 pr-24 text-sm ${localApiKeys[provider.key] !== undefined ? 'border-violet-500 ring-1 ring-violet-500' : ''}`}
              />
              <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {localApiKeys[provider.key] !== undefined && (
                  <button
                    type="button"
                    onClick={() => handleSaveApiKey(provider.key)}
                    disabled={fetchingModels[provider.key]}
                    className="px-2 py-1 text-xs bg-violet-600 hover:bg-violet-700 text-white rounded shadow-sm mr-1 disabled:opacity-50"
                  >
                    {fetchingModels[provider.key] ? t('settings.apiConfig.fields.verifying') : t('settings.apiConfig.fields.save')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowKey(prev => !prev)}
                  className="text-zinc-500 hover:text-zinc-300 transition-colors p-1"
                >
                  {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          </div>

          {/* ... Model input ... */}
          <div>
            <label className="block text-sm font-medium mb-2">{t('settings.apiConfig.fields.model')}</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <ThemedSelect
                  value={config?.model || ''}
                  onChange={(val) => updateApiConfig(provider.key, 'model', val)}
                  options={modelsList?.length > 0 ? modelsList : [{ value: '', label: t('settings.apiConfig.fields.noModelsFetched') }]}
                  placeholder={t('settings.apiConfig.fields.selectModel')}
                  ariaLabel="Model selection"
                />
              </div>
              <button
                onClick={() => {
                  // This effectively validates and saves the key if a new one is typed
                  const localKey = localApiKeys[provider.key];
                  if (localKey !== undefined) {
                    handleSaveApiKey(provider.key);
                  } else {
                    fetchModels(provider.key);
                    // Also refresh status for Ollama
                    if (provider.isLocal) ollama.checkOllamaStatus(config?.baseUrl || DEFAULT_OLLAMA_URL);
                  }
                }}
                disabled={fetchingModels[provider.key] || ((!config?.apiKey && !localApiKeys[provider.key]) && protocol !== 'ollama')}
                className={`px-3 rounded-lg border flex items-center gap-2 transition-colors ${fetchingModels[provider.key]
                  ? 'bg-zinc-800 text-zinc-500 border-zinc-800'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border-zinc-700'
                  }`}
                title={t('settings.apiConfig.fields.fetchModelsTooltip')}
              >
                <RefreshCw size={16} className={fetchingModels[provider.key] ? 'animate-spin' : ''} />
              </button>
            </div>
            {/* ... Fetch status ... */}
            {fetchError[provider.key] && (
              <div className="mt-1 flex items-center gap-1 text-red-500 text-xs">
                <AlertCircle size={12} />
                <span>{fetchError[provider.key]}</span>
              </div>
            )}
            {fetchedModels[provider.key] && !fetchError[provider.key] && (
              <div className="mt-1 flex items-center gap-1 text-green-500 text-xs">
                <CheckCircle size={12} />
                <span>{t('settings.apiConfig.fields.fetchedModels', { count: fetchedModels[provider.key].length })}</span>
              </div>
            )}
          </div>

          {/* ... Base URL input ... */}
          {(provider.showBaseUrl || isCustom) && (
            <div>
              <label className="block text-sm font-medium mb-2">{t('settings.apiConfig.fields.baseUrl')}</label>
              <input
                type="text"
                value={config?.baseUrl || provider.defaultBaseUrl}
                onChange={(e) => updateApiConfig(provider.key, 'baseUrl', e.target.value)}
                placeholder={provider.defaultBaseUrl || "https://api.example.com/v1"}
                className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm`}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
