/** Settings > Validation: which AI provider checks the records, and the options around it. */
import { useTranslation } from 'react-i18next';
import { Shield, CheckCircle, AlertCircle } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { ThemedSelect } from '../ThemedSelect';
import { getAvailableProviders, mergeCustomProviders } from './api-config/providers';
import { SettingToggle } from './SettingToggle';

const CARD = 'rounded-xl border p-4 border-border bg-bg-card text-text';

export function ValidationSection() {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();
  // Only providers a validation can really use: switched on, and with a key when they need one.
  const providers = getAvailableProviders(mergeCustomProviders(settings.apiConfig), settings.apiConfig);
  const preferred = providers.some(p => p.key === settings.preferredModelProvider) ? settings.preferredModelProvider : null;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
          <Shield size={20} className="text-text-secondary" />
          {t('settings.validation.title')}
          <span className="px-2 py-0.5 text-[10px] font-bold bg-accent/20 text-accent rounded-full uppercase">{t('settings.apiConfig.alpha')}</span>
        </h3>
        <p className="text-sm text-text-secondary">
          {t('settings.validation.description')}
        </p>
      </div>

      <div className={CARD}>
        <h4 className="font-medium mb-4">{t('settings.validation.preferredProvider')}</h4>
        <p className="text-xs text-text-subtle mb-3">
          {t('settings.validation.preferredProviderDesc')}
        </p>
        <ThemedSelect
          value={preferred ?? ''}
          onChange={value => saveSettings({ preferredModelProvider: value || null })}
          options={[
            { value: '', label: t('settings.validation.autoDetect') },
            ...providers.map(p => ({ value: p.key, label: p.name })),
          ]}
          ariaLabel={t('settings.validation.preferredProvider')}
        />
      </div>

      <div className={CARD}>
        <h4 className="font-medium mb-4">{t('settings.validation.optionsTitle')}</h4>
        <div className="space-y-4">
          <SettingToggle
            title={t('settings.validation.options.showCostValidation')}
            description={t('settings.validation.options.showCostValidationDesc')}
            checked={settings.showCostValidation ?? true}
            onChange={showCostValidation => saveSettings({ showCostValidation })}
          />
          <SettingToggle
            title={t('settings.validation.options.autoMergeDuplicates')}
            description={t('settings.validation.options.autoMergeDuplicatesDesc')}
            checked={settings.autoMergeDuplicates ?? true}
            onChange={autoMergeDuplicates => saveSettings({ autoMergeDuplicates })}
          />
          <SettingToggle
            title={t('settings.validation.options.showImportToast')}
            description={t('settings.validation.options.showImportToastDesc')}
            checked={settings.showImportToast ?? true}
            onChange={showImportToast => saveSettings({ showImportToast })}
          />
        </div>
      </div>

      <div className={CARD}>
        <div className="flex items-center gap-2 mb-3">
          {providers.length > 0 ? <CheckCircle size={16} className="text-accent" /> : <AlertCircle size={16} className="text-yellow-500" />}
          <h4 className="font-medium">{t('settings.validation.statusTitle')}</h4>
        </div>
        <p className="text-sm text-text-secondary">
          {providers.length > 0
            ? t('settings.validation.statusReady', { defaultValue: 'A provider is ready. Validation runs only when you start it.' })
            : t('settings.validation.statusNotReady', { defaultValue: 'No provider is ready. Switch one on and add its key in the API Config tab.' })}
        </p>
      </div>
    </div>
  );
}
