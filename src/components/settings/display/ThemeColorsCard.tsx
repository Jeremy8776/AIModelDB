/** The five colours of the interface. Changes to a saved (not built-in) preset are stored in it. */
import { useTranslation } from 'react-i18next';
import { RotateCcw } from 'lucide-react';
import { FOLLOW_SYSTEM, useTheme, type CustomColors, type ThemePreset } from '../../../context/ThemeContext';
import { DEFAULT_THEME } from '../../../data/themes/default';
import { LIGHT_THEME } from '../../../data/themes/light';

const HEX_PART = /^[0-9a-fA-F]{0,6}$/;

export function ThemeColorsCard({ activePreset }: { activePreset: ThemePreset }) {
  const { t } = useTranslation();
  const { theme, customColors, setCustomColors, resetColors, updatePreset, applyPreset } = useTheme();

  const updateColor = (key: keyof CustomColors, value: string) => {
    const colors = { ...customColors, [key]: value };
    if (activePreset.id === FOLLOW_SYSTEM) {
      // A colour of your own ends the following, or the next change of the system would take it away.
      applyPreset({ ...(theme === 'light' ? LIGHT_THEME : DEFAULT_THEME), colors });
      return;
    }
    setCustomColors(colors);
    if (!activePreset.isSystem) updatePreset(activePreset.id, { colors });
  };

  const fields: { label: string; key: keyof CustomColors; desc: string }[] = [
    { label: t('settings.display.accentColor'), key: 'accent', desc: t('settings.display.accentColorDesc') },
    { label: t('settings.display.background'), key: 'background', desc: t('settings.display.backgroundDesc') },
    { label: t('settings.display.cardBackground'), key: 'card', desc: t('settings.display.cardBackgroundDesc') },
    { label: t('settings.display.textColor'), key: 'text', desc: t('settings.display.textColorDesc') },
    { label: t('settings.display.borderColor'), key: 'border', desc: t('settings.display.borderColorDesc') },
  ];

  return (
    <div className="rounded-xl border p-4 border-border bg-bg-card">
      <div className="flex items-center justify-between mb-4">
        <h4 className="font-medium">{t('settings.display.customColors')}</h4>
        <div className="flex items-center gap-2">
          {!activePreset.isSystem && (
            <span className="text-[10px] text-text-subtle bg-bg-input px-2 py-1 rounded border border-border">
              {t('settings.display.autoSaving')}
            </span>
          )}
          <button
            type="button"
            // Back to the colours of the active preset, not to the global defaults
            onClick={() => (activePreset.id === FOLLOW_SYSTEM ? applyPreset(activePreset) : activePreset.colors ? setCustomColors(activePreset.colors) : resetColors())}
            className="text-xs flex items-center gap-1 px-3 py-1.5 rounded border border-border text-text-secondary hover:text-text transition-colors"
            title={`${t('common.reset')} ${activePreset.name}`}
          >
            <RotateCcw size={12} /> {t('common.reset')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {fields.map(({ label, key, desc }) => {
          const color = customColors[key] || '#000000';
          return (
            <div key={key} className="flex items-start gap-3 p-3 rounded-lg border border-border/50 bg-bg-input/20">
              <input
                type="color"
                value={color}
                onChange={(e) => updateColor(key, e.target.value)}
                aria-label={label}
                className="w-12 h-12 p-0 border-none appearance-none rounded-lg cursor-pointer shrink-0 shadow-sm transition-transform hover:scale-105"
              />
              <div className="flex-1 min-w-0">
                <div className="block text-sm font-medium mb-0.5">{label}</div>
                <p className="text-[10px] text-text-subtle mb-2 truncate">{desc}</p>
                <div className="flex items-center gap-2">
                  <span className="text-text-subtle text-xs font-mono select-none">#</span>
                  <input
                    type="text"
                    value={color.replace('#', '')}
                    onChange={(e) => {
                      const value = e.target.value.replace('#', '').trim();
                      if (HEX_PART.test(value)) updateColor(key, `#${value}`);
                    }}
                    aria-label={t('settings.display.colorCode', { defaultValue: '{{name}}: colour code', name: label })}
                    className="flex-1 bg-transparent text-xs font-mono text-text-secondary focus:ring-0 focus:outline-none"
                    spellCheck={false}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
