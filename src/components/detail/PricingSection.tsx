/**
 * Pricing card of the model detail panel. Entries are grouped into API,
 * subscription and other pricing. Renders nothing when the model has no pricing.
 * Amounts and units come from utils/priceFormat, in the currency from Settings.
 */
import { useTranslation } from 'react-i18next';
import { DollarSign } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { Model, Pricing } from '../../types';
import { safeHref } from '../../utils/external-links';
import { fmtDate } from '../../utils/format';
import { formatCurrency } from '../../utils/currency';
import { formatPrice, readCachePrices, readPrice } from '../../utils/priceFormat';
import { priceSourceOf } from '../../utils/priceSource';
import { groupPricingByType } from '../../utils/pricing';
import { TEXT_SUBTLE as textSubtle } from './styles';

interface PriceRowProps {
  entry: Pricing;
  /** Name of the line when the source gave none. */
  fallbackName: string;
  highlighted: boolean;
}

function PriceRow({ entry, fallbackName, highlighted }: PriceRowProps) {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const price = readPrice(entry, settings.currency);
  const text = price && formatPrice(price, settings.currency, t);
  // The blended figure is only useful next to the two prices it is made from.
  const hint = price?.unit.kind === 'token' && price.blended !== null ? text?.short : null;
  const cache = price?.unit.kind === 'token' ? readCachePrices(entry, settings.currency) : null;
  const cacheText = cache && [
    cache.read !== null && t('pricing.cacheRead', { defaultValue: '{{price}} cached input', price: formatCurrency(cache.read, settings.currency) }),
    cache.write !== null && t('pricing.cacheWrite', { defaultValue: '{{price}} to fill the cache', price: formatCurrency(cache.write, settings.currency) }),
  ].filter(Boolean).join(' / ');
  const details = [entry.byMaker && t('pricing.byMaker', { defaultValue: 'Price of the maker' }), hint, cacheText, !price && entry.unit, entry.notes].filter(Boolean).join(' • ');
  const source = priceSourceOf(entry);
  const origin = source && (entry.checkedAt
    ? t('pricing.sourceOn', { defaultValue: '{{source}} price, read on {{date}}', source, date: fmtDate(entry.checkedAt) })
    : t('pricing.sourceOnly', { defaultValue: '{{source}} price', source }));
  const link = safeHref(entry.url ?? undefined);

  return (
    <div className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 mb-1 ${highlighted ? 'border-accent/20 bg-accent/10' : 'border-border/50 bg-bg-card/50'}`}>
      <div className="min-w-0">
        <div className="truncate font-medium">{entry.model || fallbackName}</div>
        {details && <div className={`truncate text-xs ${textSubtle}`} title={details}>{details}</div>}
        {origin && (
          <div className={`truncate text-xs ${textSubtle}`}>
            {link ? <a href={link} target="_blank" rel="noopener noreferrer" className="underline hover:text-accent">{origin}</a> : origin}
          </div>
        )}
      </div>
      <div className="shrink-0 text-end">
        <div>{text?.amounts ?? '—'}</div>
        {text?.unit && <div className={`text-xs ${textSubtle}`}>{text.unit}</div>}
      </div>
    </div>
  );
}

export function PricingSection({ model }: { model: Model }) {
  const { t } = useTranslation();

  if (!model.pricing?.length) return null;

  const { apiPricing, subPricing, otherPricing } = groupPricingByType(model.pricing);
  const groups = [
    { id: 'api', entries: [...apiPricing].sort((a, b) => Number(!!b.byMaker) - Number(!!a.byMaker)), title: t('detailPanel.pricing.apiUsage'), fallbackName: t('pricing.apiAccess', { defaultValue: 'API access' }) },
    { id: 'sub', entries: subPricing, title: t('detailPanel.pricing.subscription'), fallbackName: t('pricing.subscriptionPlan', { defaultValue: 'Subscription' }) },
    { id: 'other', entries: otherPricing, title: t('detailPanel.pricing.other'), fallbackName: model.name },
  ].filter(group => group.entries.length > 0);

  return (
    <section className="mt-4 rounded-xl border border-border p-4">
      <div className="mb-2 flex items-center gap-2">
        <DollarSign className="size-4" />
        <strong className="text-sm">{t('detailPanel.pricing.title')}</strong>
      </div>
      <div className="grid grid-cols-1 gap-3 text-sm">
        {groups.map(group => (
          <div key={group.id}>
            <div className={`text-xs font-medium mb-1 ${textSubtle}`}>{group.title}</div>
            {group.entries.map((entry, i) => (
              <PriceRow key={`${group.id}-${i}`} entry={entry} fallbackName={group.fallbackName} highlighted={group.id !== 'other'} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
