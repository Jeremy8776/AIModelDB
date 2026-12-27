/** One data source: on/off, and what it needs before a sync can use it. */
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { useSettings } from '../../../context/SettingsContext';
import type { DisplayEntitySource, EntitySourceCategory } from '../../../services/sources/entitySources';
import { NeedsKeyBadge } from './NeedsKeyBadge';
import { SourceKeyField } from './SourceKeyField';
import { isMissingKey, ownKeyForSource, providerForSource } from './sourceKeys';

interface SourceCardProps {
  category: EntitySourceCategory;
  source: DisplayEntitySource;
  isEnabled: boolean;
  onToggle: () => void;
  /** Opens API Config on this provider. */
  onOpenApiConfig: (providerKey: string) => void;
}

export function SourceCard({ category, source, isEnabled, onToggle, onOpenApiConfig }: SourceCardProps) {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const ownKey = ownKeyForSource(category, source.key);
  const provider = providerForSource(category, source.key);
  const missingKey = source.isSelectable && isMissingKey(category, source.key, settings);

  return (
    <div
      className={`p-4 rounded-lg border-2 text-start transition-all duration-200 ${!source.isSelectable
        ? 'border-border bg-bg-input/30 opacity-60'
        : isEnabled
          ? 'border-accent bg-accent/10'
          : 'border-border bg-bg-input/50'
        }`}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={isEnabled}
        disabled={!source.isSelectable}
        onClick={onToggle}
        className={`w-full text-start group ${!source.isSelectable ? 'cursor-not-allowed' : ''}`}
      >
        <div className="flex items-center justify-between">
          <div className="flex-1 min-w-0">
            <div className={`font-semibold text-sm flex items-center gap-2 ${isEnabled ? 'text-accent' : 'text-text'} transition-colors`}>
              {source.label}
              {!source.isSelectable && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-input text-text-subtle uppercase tracking-wide">
                  {t('settings.dataSources.soon', { defaultValue: 'Soon' })}
                </span>
              )}
            </div>
            <div className={`text-xs mt-1 ${isEnabled ? 'text-text-secondary' : 'text-text-subtle'} transition-colors`}>
              {source.description}
              {category === 'models' && source.key === 'civitai' && (
                <span className="block mt-1">
                  {t('settings.dataSources.civitaiNote', { defaultValue: 'No key needed. Civitai is not available in some countries, and its sync fails there.' })}
                </span>
              )}
            </div>
          </div>
          <div className={`ms-3 w-6 h-6 shrink-0 rounded-full border-2 flex items-center justify-center transition-all ${isEnabled
            ? 'bg-accent border-accent text-white'
            : 'border-border-input group-hover:border-accent'
            }`}>
            {isEnabled && <Check size={14} strokeWidth={3} className="text-white" />}
          </div>
        </div>
      </button>
      {missingKey && (
        <div className="mt-2 flex items-center gap-2 text-xs">
          <NeedsKeyBadge />
          {provider && (
            <button
              type="button"
              onClick={() => onOpenApiConfig(provider)}
              aria-label={t('settings.dataSources.addKeyFor', { defaultValue: 'Add the {{name}} key in API Config', name: source.label })}
              className="underline text-accent"
            >
              {t('settings.dataSources.addKey', { defaultValue: 'Add it in API Config' })}
            </button>
          )}
        </div>
      )}
      {isEnabled && ownKey && <SourceKeyField sourceKey={source.key} ownKey={ownKey} />}
    </div>
  );
}
