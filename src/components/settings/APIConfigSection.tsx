/**
 * Settings > API configuration. Lays out the discovery switches, the
 * preferred provider picker, one card per provider and the custom provider
 * form. The parts and their logic live in `./api-config/`.
 *
 * `focusProvider` opens the section on one provider: its card, or the custom provider form
 * filled in for it when it has no card.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Server } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { ThemedSelect } from '../ThemedSelect';
import { mergeCustomProviders, getAvailableProviders } from './api-config/providers';
import { useProviderModels } from './api-config/useProviderModels';
import { useOllamaStatus } from './api-config/useOllamaStatus';
import { useCustomOrigins } from './api-config/useCustomOrigins';
import { PROVIDER_PRESETS } from './api-config/providerPresets';
import { ApprovedAddresses } from './api-config/ApprovedAddresses';
import { DiscoveryToggles } from './api-config/DiscoveryToggles';
import { ProviderConfigCard } from './api-config/ProviderConfigCard';
import { CustomProviderForm } from './api-config/CustomProviderForm';
import { BG_CARD as bgCard } from './api-config/styles';

export function APIConfigSection({ focusProvider }: { focusProvider?: string }) {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();
  const models = useProviderModels();
  const ollama = useOllamaStatus();
  const customOrigins = useCustomOrigins();
  const [focused, setFocused] = useState(focusProvider);

  const allProviders = mergeCustomProviders(settings.apiConfig);
  // Providers with a valid API key (or no key needed)
  const availableProviders = getAvailableProviders(allProviders, settings.apiConfig);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
          <Server size={20} className="text-text-secondary" />
          {t('settings.apiConfig.title')}
          <span className="px-2 py-0.5 text-[10px] font-bold bg-accent/20 text-accent rounded-full uppercase">{t('settings.apiConfig.alpha')}</span>
        </h3>
        <p className="text-sm text-text-secondary">
          {t('settings.apiConfig.subtitle')}
        </p>
      </div>

      <DiscoveryToggles />

      {/* Preferred Provider Selection - only show if multiple providers are available */}
      {availableProviders.length > 1 && (
        <div className={`rounded-xl border p-4 ${bgCard}`}>
          <div className="mb-3">
            <h4 className="font-medium mb-1">{t('settings.apiConfig.preferredProvider.title')}</h4>
            <div className="text-xs text-zinc-500 mb-2">
              {t('settings.apiConfig.preferredProvider.description')}
            </div>
            <ThemedSelect
              value={settings.preferredModelProvider || availableProviders[0]?.key || ''}
              onChange={(value) => saveSettings({ preferredModelProvider: value })}
              options={availableProviders.map(p => ({
                value: p.key,
                label: p.name
              }))}
              ariaLabel={t('settings.apiConfig.preferredProvider.title')}
            />
          </div>
        </div>
      )}

      {allProviders.map((provider) => (
        <ProviderConfigCard key={provider.key} provider={provider} models={models} ollama={ollama} customOrigins={customOrigins} focused={provider.key === focused} />
      ))}

      <CustomProviderForm
        customOrigins={customOrigins}
        preset={allProviders.some(p => p.key === focused) ? undefined : PROVIDER_PRESETS.find(p => p.key === focused)}
        onAdded={setFocused}
      />

      <ApprovedAddresses customOrigins={customOrigins} />

    </div>
  );
}
