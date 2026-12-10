/**
 * Pricing card of the model detail panel. Entries are grouped into API,
 * subscription and other pricing. Renders nothing when the model has no pricing.
 */
import { useTranslation } from 'react-i18next';
import { DollarSign } from 'lucide-react';
import { Model } from '../../types';
import { getPricingType, groupPricingByType } from '../../utils/pricing';
import { TEXT_SUBTLE as textSubtle } from './styles';

export function PricingSection({ model }: { model: Model }) {
  const { t } = useTranslation();

  if (!model.pricing?.length) return null;

  return (
    <section className="mt-4 rounded-xl border border-border p-4">
      <div className="mb-2 flex items-center gap-2">
        <DollarSign className="size-4" />
        <strong className="text-sm">{t('detailPanel.pricing.title')}</strong>
      </div>
      <div className="grid grid-cols-1 gap-3 text-sm">
        {/* Group pricing by type */}
        {(() => {
          const { apiPricing, subPricing, otherPricing } = groupPricingByType(model.pricing);

          return (
            <>
              {/* API Pricing */}
              {apiPricing.length > 0 && (
                <div>
                  <div className={`text-xs font-medium mb-1 ${textSubtle}`}>{t('detailPanel.pricing.apiUsage')}</div>
                  {apiPricing.map((p, i) => (
                    <div
                      key={`api-${i}`}
                      className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 mb-1 border-accent/20 bg-accent/10"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{p.model || 'API Access'}</div>
                        <div className={`truncate text-xs ${textSubtle}`}>
                          {(() => {
                            // Enterprise-friendly format
                            const currency = p.currency || '$';
                            if (p.flat != null) {
                              const per1K = Number(p.flat) / 1000;
                              return `~${currency}${per1K.toFixed(3)} ${t('detailPanel.pricing.per1k')}`;
                            } else if (p.input != null && p.output != null) {
                              const inputPer1K = Number(p.input) / 1000;
                              const outputPer1K = Number(p.output) / 1000;
                              const blended = (inputPer1K * 3 + outputPer1K) / 4;
                              return `~${currency}${blended.toFixed(3)} ${t('detailPanel.pricing.per1kBlended')}`;
                            }
                            return t('detailPanel.pricing.apiPricing');
                          })()}{p.notes ? ` • ${p.notes}` : ''}
                        </div>
                      </div>
                      <div className="text-right text-xs opacity-60">
                        {p.flat != null
                          ? `${p.currency || '$'}${p.flat}/1M`
                          : (p.input != null || p.output != null)
                            ? `${p.currency || '$'}${p.input ?? '?'}/${p.output ?? '?'} per 1M`
                            : '—'}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Subscription Pricing */}
              {subPricing.length > 0 && (
                <div>
                  <div className={`text-xs font-medium mb-1 ${textSubtle}`}>{t('detailPanel.pricing.subscription')}</div>
                  {subPricing.map((p, i) => (
                    <div
                      key={`sub-${i}`}
                      className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 mb-1 border-accent/20 bg-accent/10"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{p.model || 'Subscription'}</div>
                        <div className={`truncate text-xs ${textSubtle}`}>
                          {p.unit || t('detailPanel.pricing.monthly')}{p.notes ? ` • ${p.notes}` : ''}
                        </div>
                      </div>
                      <div className="text-right">
                        {p.flat != null ? `${p.currency || '$'}${p.flat}` : '—'}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Other Pricing */}
              {otherPricing.length > 0 && (
                <div>
                  <div className={`text-xs font-medium mb-1 ${textSubtle}`}>{t('detailPanel.pricing.other')}</div>
                  {otherPricing.map((p, i) => (
                    <div
                      key={`other-${i}`}
                      className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 mb-1 border-border/50 bg-bg-card/50"
                    >
                      <div className="min-w-0">
                        <div className="truncate">{p.model || model.name}</div>
                        <div className={`truncate text-xs ${textSubtle}`}>
                          {getPricingType(p)} • {p.unit || 'License'}{p.notes ? ` • ${p.notes}` : ''}
                        </div>
                      </div>
                      <div className="text-right">
                        {p.flat != null
                          ? `${p.currency || '$'}${p.flat}`
                          : (p.input != null || p.output != null)
                            ? `${p.currency || '$'}${p.input ?? '?'} in → ${p.output ?? '?'} out`
                            : '—'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        })()}
      </div>
    </section>
  );
}
