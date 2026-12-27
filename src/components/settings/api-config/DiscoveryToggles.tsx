/**
 * The switches at the top of the API configuration screen for AI use during a sync: finding
 * models on this computer, finding models with a paid provider, and the paid safety check.
 */
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../../context/SettingsContext';
import { SettingToggle } from '../SettingToggle';
import { BG_CARD as bgCard } from './styles';

export function DiscoveryToggles() {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();

  return (
    <div className={`rounded-xl border p-4 space-y-5 ${bgCard}`}>
      <SettingToggle
        title={t('settings.apiConfig.localDiscovery.title')}
        description={t('settings.apiConfig.localDiscovery.description')}
        checked={settings.dataSources?.localDiscovery ?? false}
        onChange={localDiscovery => saveSettings({ dataSources: { ...settings.dataSources, localDiscovery } })}
      />
      <SettingToggle
        title={t('settings.apiConfig.apiDiscovery.title')}
        description={t('settings.apiConfig.apiDiscovery.costDescription', { defaultValue: 'Each sync asks your AI provider for new models. Your provider may charge for this.' })}
        checked={settings.aiDiscoveryEnabled ?? false}
        onChange={aiDiscoveryEnabled => saveSettings({ aiDiscoveryEnabled })}
      />
      <SettingToggle
        title={t('settings.apiConfig.safetyCheck.title', { defaultValue: 'AI Safety Check' })}
        description={<>
          {t('settings.apiConfig.safetyCheck.description', { defaultValue: 'After a sync, sends new models to your AI provider to find adult content that the keyword filter missed. Your provider may charge for this. The app asks before each check.' })}
          {settings.aiSafetyCheck && !settings.enableNSFWFiltering && (
            <span className="block mt-1 text-yellow-500">
              {t('settings.apiConfig.safetyCheck.needsFilter', { defaultValue: 'This check does not run now, because content filtering is off in the Security tab.' })}
            </span>
          )}
        </>}
        checked={settings.aiSafetyCheck ?? false}
        onChange={aiSafetyCheck => saveSettings({ aiSafetyCheck })}
      />
    </div>
  );
}
