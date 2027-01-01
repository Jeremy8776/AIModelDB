import React, { useContext, memo } from 'react';
import { useTranslation } from 'react-i18next';
import ThemeContext from '../context/ThemeContext';
import { useSettings } from '../context/SettingsContext';
import { Model } from '../types';
import { RoundCheckbox } from './RoundCheckbox';
import { ENTITY_GRID } from './table/entityGrid';
import { kfmt } from '../utils/format';
import { detectCurrency, validateModelCost } from '../utils/currency';
import { formatReleaseDate } from '../utils/pricing';
import { realSources } from '../utils/agentSource';
import { formatPrice, mainApiPrice, mainSubscription, readPrice } from '../utils/priceFormat';
import { priceSourceOf } from '../utils/priceSource';
import { memoryFit, memoryNeededGb } from '../utils/memoryFit';
import { nextRetirement, retiresSoon } from '../utils/retirement';
import { FIT_COLOR, fitLabel, retirementText, sizeLine } from './modelFacts';

/** "24GB", "8 GB VRAM". Not "webgpu" or "ngboost". */
const MEMORY_TAG = /^\d+(\.\d+)?\s?gb(\s?v?ram)?$/i;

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
    // One badge for pay-per-use and one for the plan, each with its unit.
    const prices = [mainApiPrice(model), mainSubscription(model)].flatMap(entry => {
      const price = readPrice(entry, settings.currency);
      return price ? [formatPrice(price, settings.currency, t).short] : [];
    });
    const isLocal = model.hosting?.weights_available === true;
    const fit = memoryFit(model, settings.memoryGb);
    const neededGb = memoryNeededGb(model);
    const memoryTag = isLocal && !fit ? (model.tags || []).find(tag => MEMORY_TAG.test(tag)) : undefined;
    if (!isLocal && prices.length === 0) return <span>—</span>;

    const badge = 'px-1.5 py-0.5 rounded text-sm font-medium whitespace-nowrap';
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        {fit && neededGb !== null && (
          <span
            className={`${badge} ${FIT_COLOR[fit]}`}
            title={t('memoryFit.estimate', { defaultValue: 'Estimate: needs about {{needed}} GB, you have {{memory}} GB. It does not say how fast the model runs.', needed: Math.ceil(neededGb), memory: settings.memoryGb })}
          >
            {fitLabel(fit, t)}
          </span>
        )}
        {isLocal && !fit && (
          <span className={`${badge} text-blue-500 bg-blue-500/10`} title={t('table.localHint', { defaultValue: 'The weights can be downloaded. See the licence for what is allowed.' })}>
            {t('common.local', { defaultValue: 'Local' })}
          </span>
        )}
        {memoryTag && <span className={`${badge} text-text-secondary bg-bg-input`} title={t('table.minVram', { defaultValue: 'Minimum VRAM requirement (from tags)' })}>{memoryTag}</span>}
        {prices.map(price => <span key={price} className={`${badge} text-text-secondary bg-bg-input`}>{price}</span>)}
      </span>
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

    const source = priceSourceOf(pricing);
    if (source) summary += ` · ${t('pricing.sourceOnly', { defaultValue: '{{source}} price', source })}`;

    if (sourceCurrency !== targetCurrency) {
      summary += ` ${t('pricing.convertedFrom', { defaultValue: '(converted from {{currency}})', currency: sourceCurrency })}`;
    }

    // Add validation info
    if (settings.showCostValidation) {
      const validation = validateModelCost(pricing, model.name, model.domain);
      if (!validation.isValid) {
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
  const facts = sizeLine(m, t);
  const retirement = nextRetirement(m);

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
          <span dir="auto" className={`max-w-full self-start truncate text-sm ${textMain}`} title={name}>{name.replace(/^[^/]+\//, '')}</span>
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

      <div className={`min-w-0 text-sm ${textSecondary}`}>
        <div className="truncate">{formatReleaseDate(m)}</div>
        {retirement && retiresSoon(retirement) && (
          <div className="truncate text-xs text-amber-700 dark:text-amber-400" title={`${retirement.host}: ${retirementText(retirement, t)}`}>{retirementText(retirement, t)}</div>
        )}
      </div>
      <div className={`min-w-0 text-sm ${textSecondary}`}>
        <div className="truncate">{m.domain}</div>
        {facts && <div className={`truncate text-xs ${subtleText}`} title={facts}>{facts}</div>}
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
