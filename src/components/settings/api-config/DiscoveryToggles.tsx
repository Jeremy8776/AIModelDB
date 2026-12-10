/**
 * The two discovery switches at the top of the API configuration screen:
 * cloud (API) discovery and local discovery. Each saves on change.
 */
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { useSettings } from '../../../context/SettingsContext';
import { BG_CARD as bgCard } from './styles';

export function DiscoveryToggles() {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className={`rounded-xl border p-4 ${bgCard}`}>
        <label className="flex items-center justify-between cursor-pointer group">
          <div className="pr-4">
            <h4 className="font-medium text-base">{t('settings.apiConfig.apiDiscovery.title')}</h4>
            <p className="text-xs text-text-subtle mt-1">
              {t('settings.apiConfig.apiDiscovery.description')}
            </p>
          </div>
          <div className="relative flex items-center justify-center shrink-0">
            <input
              type="checkbox"
              checked={settings.dataSources?.apiDiscovery ?? false}
              onChange={(e) => saveSettings({
                dataSources: {
                  ...settings.dataSources,
                  apiDiscovery: e.target.checked
                }
              })}
              className="sr-only"
            />
            <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${settings.dataSources?.apiDiscovery
              ? 'bg-accent border-accent'
              : 'border-border-input group-hover:border-accent'
              }`}>
              {settings.dataSources?.apiDiscovery && <Check size={14} strokeWidth={3} className="text-white" />}
            </div>
          </div>
        </label>
      </div>

      <div className={`rounded-xl border p-4 ${bgCard}`}>
        <label className="flex items-center justify-between cursor-pointer group">
          <div className="pr-4">
            <h4 className="font-medium text-base">{t('settings.apiConfig.localDiscovery.title')}</h4>
            <p className="text-xs text-text-subtle mt-1">
              {t('settings.apiConfig.localDiscovery.description')}
            </p>
          </div>
          <div className="relative flex items-center justify-center shrink-0">
            <input
              type="checkbox"
              checked={settings.dataSources?.localDiscovery ?? false}
              onChange={(e) => saveSettings({
                dataSources: {
                  ...settings.dataSources,
                  localDiscovery: e.target.checked
                }
              })}
              className="sr-only"
            />
            <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${settings.dataSources?.localDiscovery
              ? 'bg-accent border-accent'
              : 'border-zinc-600 group-hover:border-zinc-500'
              }`}>
              {settings.dataSources?.localDiscovery && <Check size={14} strokeWidth={3} className="text-white" />}
            </div>
          </div>
        </label>
      </div>
    </div>
  );
}
