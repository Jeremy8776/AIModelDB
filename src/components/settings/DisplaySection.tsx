/**
 * Settings > Display: language, colours and style (in `./display/`), currency, interface
 * options and page size.
 */
import { useTranslation } from 'react-i18next';
import { Palette, Globe } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { SYSTEM_PRESETS } from '../../data/themePresets';
import { ThemedSelect } from '../ThemedSelect';
import { CURRENCY_NAMES, CurrencyCode, RATES_DATE } from '../../utils/currency';
import { fmtDate } from '../../utils/format';
import { LanguageSelector } from './LanguageSelector';
import { SettingToggle } from './SettingToggle';
import { ThemeColorsCard } from './display/ThemeColorsCard';
import { ThemePresetsCard } from './display/ThemePresetsCard';

const CARD = 'rounded-xl border p-4 border-border bg-bg-card';
const PAGE_SIZES = [50, 100, 500];

export function DisplaySection() {
  const { t } = useTranslation();
  const { savedPresets, activePresetId } = useTheme();
  const { settings, saveSettings } = useSettings();

  const activePreset = [...SYSTEM_PRESETS, ...savedPresets].find(p => p.id === activePresetId) || SYSTEM_PRESETS[0];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
          <Palette size={20} className="text-text-secondary" />
          {t('settings.display.title')}
        </h3>
        <p className="text-sm text-text-secondary">
          {t('settings.display.description')}
        </p>
      </div>

      <div className={CARD}>
        <h4 className="font-medium mb-4 flex items-center gap-2">
          <Globe size={16} className="text-text-secondary" />
          {t('settings.display.language')}
        </h4>
        <LanguageSelector />
      </div>

      <ThemeColorsCard activePreset={activePreset} />
      <ThemePresetsCard activePreset={activePreset} />

      <div className={CARD}>
        <h4 className="font-medium mb-4">{t('settings.display.currencyAndCosts')}</h4>
        <div className="space-y-4">
          <div>
            <div className="block text-sm font-medium mb-2">{t('settings.display.defaultCurrency')}</div>
            <ThemedSelect
              value={settings.currency || 'USD'}
              onChange={(value) => saveSettings({ currency: value as CurrencyCode })}
              options={Object.entries(CURRENCY_NAMES).map(([code, name]) => ({ value: code, label: `${code} - ${name}` }))}
              ariaLabel={t('settings.display.defaultCurrency')}
            />
            {(settings.currency || 'USD') !== 'USD' && (
              <p className="mt-2 text-xs text-text-secondary">
                {t('pricing.ratesFrom', { defaultValue: 'Converted with exchange rates from {{date}}.', date: fmtDate(RATES_DATE) })}
              </p>
            )}
          </div>
          <SettingToggle
            title={t('settings.display.showCostValidation')}
            checked={settings.showCostValidation ?? true}
            onChange={showCostValidation => saveSettings({ showCostValidation })}
          />
        </div>
      </div>

      <div className={CARD}>
        <h4 className="font-medium mb-4">{t('settings.display.interfaceOptions')}</h4>
        <SettingToggle
          title={t('settings.display.showConsoleButton')}
          description={t('settings.display.showConsoleButtonDesc')}
          checked={settings.showConsoleButton ?? false}
          onChange={showConsoleButton => saveSettings({ showConsoleButton })}
        />
      </div>

      <div className={CARD}>
        <h4 className="font-medium mb-1">{t('settings.display.pagination')}</h4>
        <p className="text-xs text-text-subtle mb-3">
          {t('settings.display.pageSizeHint', { defaultValue: 'For the Models list, each time the app starts. The list itself has a control to change it for now.' })}
        </p>
        <ThemedSelect
          value={String(settings.defaultPageSize ?? 0)}
          onChange={(value) => saveSettings({ defaultPageSize: Number(value) })}
          options={[
            ...PAGE_SIZES.map(size => ({ value: String(size), label: t('settings.display.perPage', { defaultValue: '{{size}} per page', size }) })),
            { value: '0', label: t('settings.display.showAll', { defaultValue: 'Show all' }) },
          ]}
          ariaLabel={t('settings.display.defaultPageSize')}
        />
      </div>
    </div>
  );
}
