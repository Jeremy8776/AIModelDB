import React, { useContext, memo, Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import ThemeContext from '../context/ThemeContext';
import { useSettings } from '../context/SettingsContext';
import { Model } from '../types';
import { RoundCheckbox } from './RoundCheckbox';
import { ENTITY_GRID } from './table/entityGrid';
import { kfmt } from '../utils/format';
import { detectCurrency, validateModelCost, factCheckModelCost } from '../utils/currency';
import { formatReleaseDate } from '../utils/pricing';
import { realSources } from '../utils/agentSource';
import { formatPrice, mainApiPrice, mainSubscription, readPrice } from '../utils/priceFormat';

/** Sources named in a row. The tooltip and the detail panel have the full list. */
const ROW_SOURCES = 3;

interface ModelRowProps {
  m: Model;
  onOpen: (m: Model, element?: HTMLElement) => void;
  isActive?: boolean;
  isSelected?: boolean;
  onSelect?: (m: Model, selected: boolean) => void;
  isFocused?: boolean;
  onToggleFavorite?: (m: Model) => void;
  onToggleNSFWFlag?: (m: Model) => void;
}

export const ModelRow = memo(function ModelRow({
  m,
  onOpen,
  isActive,
  isSelected,
  onSelect,
  isFocused,
  onToggleFavorite,
  onToggleNSFWFlag,
}: ModelRowProps) {
  const { theme } = useContext(ThemeContext);
  const { settings } = useSettings();
  const { t } = useTranslation();

  const rowBg = isActive
    ? 'border-accent/50 bg-accent/10 shadow-[0_0_15px_rgba(var(--accent-rgb,139,92,246),0.1)]'
    : 'border-border bg-bg-card';

  const textMain = 'text-text';
  const textSecondary = 'text-text-secondary';
  const subtleText = 'text-text-subtle';

  const getCostDisplay = (model: Model): React.JSX.Element => {
    // Check if model is open-source
    const isOpenSource = (model.license?.type === 'OSI' || model.license?.type === 'Copyleft') && model.license?.name && model.license.name !== 'Proprietary';

    // If open-source and no pricing, show Free and Local Run badge only
    if ((!model.pricing || model.pricing.length === 0) && isOpenSource) {
      const vramTag = (model.tags || []).find(tag => /vram|gb|gpu/i.test(tag));
      return (
        <span className="inline-flex items-center gap-1">
          <span className="px-1.5 py-0.5 rounded text-green-500 bg-green-500/10 text-sm font-medium">{t('comparison.free', { defaultValue: 'Free' })}</span>
          <span className="px-1.5 py-0.5 rounded text-blue-500 bg-blue-500/10 text-sm font-medium">{t('common.local', { defaultValue: 'Local' })}</span>
          {vramTag && (
            <span className="px-1.5 py-0.5 rounded text-text-secondary bg-bg-input text-sm font-medium" title={t('table.minVram', { defaultValue: 'Minimum VRAM requirement (from tags)' })}>{vramTag}</span>
          )}
        </span>
      );
    }
    if (!model.pricing || model.pricing.length === 0) return <span>—</span>;

    // One badge for pay-per-use and one for the plan, each with its unit.
    const displays = [mainApiPrice(model), mainSubscription(model)].flatMap(entry => {
      const price = readPrice(entry, settings.currency);
      return price ? [formatPrice(price, settings.currency, t).short] : [];
    });

    if (displays.length === 0) {
      return <span>—</span>;
    }

    const renderBadge = (label: string) => (
      <span className="px-1.5 py-0.5 rounded text-text-secondary bg-bg-input text-sm font-medium whitespace-nowrap">{label}</span>
    );

    // If open-source with API pricing, show both Free/Local AND API cost
    const vramTag = (model.tags || []).find(tag => /vram|gb|gpu/i.test(tag));
    return (
      <div className="flex items-center gap-1">
        <div className="flex flex-wrap gap-1">
          {isOpenSource && (
            <Fragment>
              <span className="px-1.5 py-0.5 rounded text-green-500 bg-green-500/10 text-sm font-medium">{t('comparison.free', { defaultValue: 'Free' })}</span>
              <span className="px-1.5 py-0.5 rounded text-blue-500 bg-blue-500/10 text-sm font-medium">{t('common.local', { defaultValue: 'Local' })}</span>
              {vramTag && (
                <span className="px-1.5 py-0.5 rounded text-text-secondary bg-bg-input text-sm font-medium" title={t('table.minVram', { defaultValue: 'Minimum VRAM requirement (from tags)' })}>{vramTag}</span>
              )}
            </Fragment>
          )}
          {displays.map((display, index) => (
            <Fragment key={index}>{renderBadge(display)}</Fragment>
          ))}
        </div>
      </div>
    );
  };

  // Get cost summary for tooltip
  const getCostSummary = (model: Model): string => {
    if (!model.pricing || model.pricing.length === 0) return t('pricing.none', { defaultValue: 'No pricing information available' });

    const pricing = mainApiPrice(model) ?? mainSubscription(model) ?? model.pricing[0];
    const sourceCurrency = detectCurrency(pricing);
    const targetCurrency = settings.currency;
    const price = readPrice(pricing, targetCurrency);

    let summary: string;
    if (price) {
      const text = formatPrice(price, targetCurrency, t);
      summary = [text.amounts, text.unit].filter(Boolean).join(' ');
    } else {
      summary = t('pricing.variable', { defaultValue: 'Variable pricing' });
    }

    if (sourceCurrency !== targetCurrency) {
      summary += ` ${t('pricing.convertedFrom', { defaultValue: '(converted from {{currency}})', currency: sourceCurrency })}`;
    }

    // Add validation info
    if (settings.showCostValidation) {
      const validation = validateModelCost(pricing, model.name, model.domain);
      const factCheck = factCheckModelCost(model.name, pricing);

      // "No reference price" is not a problem with the price, so look at the verdict, not at the notes.
      if (!validation.isValid || !factCheck.isValid) {
        summary += `\n${t('pricing.checkPrice', { defaultValue: 'This price looks unusual. Check it at the source.' })}`;
      }
    }

    if (model.pricing.length > 1) {
      summary += ` ${t('pricing.optionCount', { defaultValue: '({{total}} pricing options)', total: model.pricing.length })}`;
    }

    return summary;
  };

  const name = m.name || t('table.unknownModel', { defaultValue: 'Unknown Model' });
  const license = m.license?.name || t('common.unknown', { defaultValue: 'Unknown' });

  const sources = realSources(m.source);

  return (
    <div
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('button') || target.closest('input') || target.closest('[role="checkbox"]')) return;
        onOpen(m, e.currentTarget);
      }}
      className={`group/row relative ${ENTITY_GRID} w-full rounded-xl border ${rowBg} px-3 py-2 text-start transition cursor-pointer hover:border-accent ${isFocused ? 'ring-2 ring-accent z-10' : ''}`}
    >
      <div className="flex justify-start items-center h-full ps-6">
        <RoundCheckbox
          checked={!!isSelected}
          onChange={(checked) => onSelect && onSelect(m, checked)}
          size="sm"
          ariaLabel={t('table.selectRow', { defaultValue: 'Select {{name}}', name: m.name })}
        />
      </div>

      <div className="flex min-w-0 items-center gap-2 overflow-hidden text-start">
        <div className="flex min-w-0 flex-col">
          <span className={`truncate text-sm ${textMain}`} title={name}>{name.replace(/^[^/]+\//, '')}</span>
          <span className={`truncate text-xs ${subtleText} flex items-center gap-1`}>
            <span className="truncate">{m.provider || ((m.name || '').includes('/') ? (m.name || '').split('/')[0] : '')}</span> · {kfmt(m.downloads)}
            {sources.length > 0 && (
              <span className="truncate" title={sources.join(', ')}>
                · {sources.slice(0, ROW_SOURCES).join(', ')}{sources.length > ROW_SOURCES ? ` +${sources.length - ROW_SOURCES}` : ''}
              </span>
            )}
          </span>
        </div>
      </div>

      <div className={`truncate text-sm ${textSecondary}`}>
        {formatReleaseDate(m)}
      </div>
      <div className={`flex items-center gap-2 text-sm ${textSecondary} overflow-hidden`}>
        <span className="truncate">{m.domain}</span>
      </div>
      <div className={`min-w-0 overflow-hidden text-sm ${textSecondary}`} title={getCostSummary(m)}>
        {getCostDisplay(m)}
      </div>
      <div className={`truncate text-sm ${textSecondary}`} title={license}>{license}</div>
    </div>
  );
});

export function SkeletonRow() {
  return (
    <div className={`${ENTITY_GRID} w-full rounded-xl border border-border bg-bg-card px-3 py-3`}>
      <div className="h-4 rounded w-4 ms-6 bg-bg-input animate-pulse" />
      <div className="h-4 rounded bg-bg-input animate-pulse" />
      <div className="h-4 rounded bg-bg-input animate-pulse" />
      <div className="h-4 rounded bg-bg-input animate-pulse" />
      <div className="h-4 rounded bg-bg-input animate-pulse" />
      <div className="h-4 rounded bg-bg-input animate-pulse" />
    </div>
  );
}
