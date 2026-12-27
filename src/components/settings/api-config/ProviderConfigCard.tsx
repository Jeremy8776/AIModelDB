/**
 * One provider card in Settings > API configuration: on/off, API key, model and server
 * address. The Ollama card also shows the status of the service.
 *
 * `focused` marks the card another screen asked for (a data source without a key). That card,
 * and one with a saved key, shows its fields also when the provider is off: the data source
 * of the same provider uses the key whatever the switch says.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { useSettings } from '../../../context/SettingsContext';
import { patchApiProvider } from '../../../context/settingsStorage';
import type { ProviderCfg } from '../../../types';
import { showConfirmation } from '../../../utils/confirmation';
import { AddressField } from './AddressField';
import { ApiKeyField } from './ApiKeyField';
import { ModelField } from './ModelField';
import { resolveProtocol } from './modelFetch';
import { OllamaStatusPanel } from './OllamaStatusPanel';
import { ApiProviderInfo, DEFAULT_OLLAMA_URL } from './providers';
import type { CustomOrigins } from './useCustomOrigins';
import type { OllamaStatusState } from './useOllamaStatus';
import type { ProviderModels } from './useProviderModels';
import { BG_CARD as bgCard } from './styles';

interface ProviderConfigCardProps {
  provider: ApiProviderInfo;
  models: ProviderModels;
  ollama: OllamaStatusState;
  customOrigins: CustomOrigins;
  focused?: boolean;
}

export function ProviderConfigCard({ provider, models, ollama, customOrigins, focused = false }: ProviderConfigCardProps) {
  const { t } = useTranslation();
  const { settings, saveSettings, removeApiProvider } = useSettings();
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focused) cardRef.current?.scrollIntoView?.({ block: 'center' });
  }, [focused]);

  const config: ProviderCfg = settings.apiConfig?.[provider.key] ?? { enabled: false };
  const { enabled, isCustom } = config;
  const protocol = resolveProtocol(config.protocol, provider.key);
  const needsKey = protocol !== 'ollama';
  const baseUrl = config.baseUrl || provider.defaultBaseUrl;
  const patch = (change: Partial<ProviderCfg>) => saveSettings(patchApiProvider(provider.key, change));

  const refresh = () => {
    if (provider.isLocal) void ollama.checkOllamaStatus(baseUrl || DEFAULT_OLLAMA_URL);
    else if (models.keyDrafts[provider.key] !== undefined) void models.saveKey(provider.key);
    else void models.fetchModels(provider.key);
  };

  const confirmDelete = () => showConfirmation({
    title: t('settings.apiConfig.provider.deleteTitle', { defaultValue: 'Delete {{name}}?', name: provider.name }),
    message: t('settings.apiConfig.provider.deleteMessage', { defaultValue: 'Its address, API key and model choice are removed from this device.' }),
    type: 'danger',
    confirmText: t('common.delete'),
    onConfirm: () => {
      models.forget(provider.key);
      void removeApiProvider(provider.key);
    },
  });

  return (
    <div ref={cardRef} className={`rounded-xl border p-4 ${bgCard} ${focused ? 'ring-1 ring-accent' : ''}`}>
      <div className="flex items-center justify-between mb-4">
        <label htmlFor={`enable-${provider.key}`} className="flex items-center gap-3 cursor-pointer flex-1 select-none group">
          <div className="relative flex items-center justify-center">
            <input
              type="checkbox"
              id={`enable-${provider.key}`}
              checked={enabled}
              onChange={(e) => patch({ enabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-accent ${enabled
              ? 'bg-accent border-accent'
              : 'border-border-input group-hover:border-accent'
              }`}>
              {enabled && <Check size={14} strokeWidth={3} className="text-white" />}
            </div>
          </div>
          <div>
            <h4 className={`font-medium text-lg transition-colors ${enabled ? 'text-text' : 'text-text-secondary'}`}>
              {provider.name}
              {isCustom && <span className="ml-2 text-xs bg-bg-input text-text-secondary px-2 py-0.5 rounded">{t('settings.apiConfig.provider.custom')}</span>}
              {provider.isLocal && <span className="ml-2 text-xs bg-green-900/40 text-green-400 border border-green-800 px-2 py-0.5 rounded font-mono">{t('settings.apiConfig.provider.runLocally')}</span>}
            </h4>
            {isCustom && <div className="text-xs text-text-subtle uppercase tracking-wider font-bold mt-0.5">{protocol}</div>}
          </div>
        </label>
        {isCustom && (
          <button type="button" onClick={confirmDelete} className="text-red-500 hover:text-red-400 text-sm px-3 py-1">
            {t('settings.apiConfig.provider.delete')}
          </button>
        )}
      </div>

      {(enabled || focused || config.apiKey) && (
        <div className="space-y-4">
          {!enabled && (
            <p className="text-xs text-text-secondary">
              {t('settings.apiConfig.provider.keyOnlyHint', { defaultValue: 'For the data source, the key is enough. Switch the provider on only if you also want to use it for AI checks.' })}
            </p>
          )}

          {provider.isLocal && <OllamaStatusPanel ollama={ollama} baseUrl={baseUrl || DEFAULT_OLLAMA_URL} />}

          <ApiKeyField provider={provider} storedKey={config.apiKey ?? ''} optional={!needsKey} models={models} autoFocus={focused} />

          <ModelField
            provider={provider}
            config={config}
            fetching={!!models.fetchingModels[provider.key]}
            error={models.fetchError[provider.key] ?? ''}
            canRefresh={!needsKey || !!(models.keyDrafts[provider.key] ?? config.apiKey)}
            onChange={model => patch({ model })}
            onRefresh={refresh}
          />

          {(provider.showBaseUrl || isCustom) && (
            <AddressField
              id={`address-${provider.key}`}
              value={baseUrl}
              defaultValue={isCustom ? '' : provider.defaultBaseUrl}
              customOrigins={customOrigins}
              onSave={address => patch({ baseUrl: address })}
              onReady={address => { if (provider.isLocal) void ollama.checkOllamaStatus(address); }}
            />
          )}
        </div>
      )}
    </div>
  );
}
