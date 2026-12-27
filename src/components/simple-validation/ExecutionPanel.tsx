/**
 * Right column of the validation window: estimated cost, time and tokens, and the optional
 * batch settings. The numbers come from validationPlan and are estimates.
 */
import { useTranslation } from 'react-i18next';
import { Clock, Coins, Settings } from 'lucide-react';
import { CurrencyCode, formatCurrency } from '../../utils/currency';

const cardBg = 'bg-card border-border';

export interface BatchSettings {
  /** False: the app chooses. */
  manual: boolean;
  batchSize: number;
  pauseMs: number;
}

interface ExecutionPanelProps {
  settings: BatchSettings;
  onSettingsChange: (settings: BatchSettings) => void;
  /** Null when the price is not known. */
  costUsd: number | null;
  /** The price was read from the provider just now. */
  livePrice: boolean;
  currency: CurrencyCode;
  providerName: string;
  targetCount: number;
  totalTokens: number;
  etaSeconds: number;
}

const formatEta = (s: number) => s < 60 ? `${Math.ceil(s)}s` : s < 3600 ? `${Math.ceil(s / 60)}m` : `${Math.floor(s / 3600)}h${Math.ceil((s % 3600) / 60)}m`;

export function ExecutionPanel({
  settings, onSettingsChange, costUsd, livePrice, currency, providerName, targetCount, totalTokens, etaSeconds
}: ExecutionPanelProps) {
  const { t } = useTranslation();
  const costText = costUsd === null
    ? t('simpleValidation.priceUnknown', { defaultValue: 'Price not known' })
    : costUsd > 0 ? formatCurrency(costUsd, currency) : t('simpleValidation.free');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <Settings className="size-4 text-violet-500" />
          <h3 className="text-sm font-semibold uppercase tracking-wide opacity-80">{t('simpleValidation.execution')}</h3>
        </div>
        <button onClick={() => onSettingsChange({ ...settings, manual: !settings.manual })} className="text-[10px] text-violet-500 underline decoration-dotted">
          {settings.manual ? t('simpleValidation.defaultSettings') : t('simpleValidation.advanced')}
        </button>
      </div>

      <div className="flex-1 space-y-4">
        {/* COST CARD */}
        <div className={`rounded-xl border ${cardBg} p-5 shadow-sm relative overflow-hidden group`}>
          <div className="relative z-10">
            <div className="flex justify-between items-start mb-2">
              <div className="text-[10px] font-bold opacity-70 uppercase tracking-wide flex items-center gap-1.5">
                <Coins className="size-3 text-violet-500" /> {t('simpleValidation.estimatedCost')}
              </div>
              {livePrice && (
                <span className="text-[9px] bg-violet-500/10 text-violet-600 px-1.5 py-0.5 rounded border border-violet-500/20">
                  {t('simpleValidation.livePricing')}
                </span>
              )}
            </div>

            <div className="flex items-baseline gap-1 mb-1">
              <span className={`text-3xl font-bold ${costUsd !== null && costUsd > 0.01 ? 'text-text' : 'text-zinc-500'}`}>
                {costText}
              </span>
              {costUsd !== null && costUsd > 0 && costUsd < 0.01 && <span className="text-xs text-zinc-400">(&lt;$0.01)</span>}
            </div>
            <div className="text-[11px] opacity-60 mb-3">{t('simpleValidation.modelsVia', { count: targetCount, provider: providerName })}</div>

            <div className="grid grid-cols-2 gap-3 text-xs border-t border-border pt-3">
              <div>
                <div className="opacity-50 text-[10px]">{t('simpleValidation.eta')}</div>
                <div className="font-semibold flex items-center gap-1"><Clock className="size-3 text-violet-500" />{formatEta(etaSeconds)}</div>
              </div>
              <div>
                <div className="opacity-50 text-[10px]">{t('simpleValidation.tokens')}</div>
                <div className="font-semibold">~{Math.ceil(totalTokens / 1000)}k</div>
              </div>
            </div>
          </div>
        </div>

        {/* Batch Settings */}
        <div className={`rounded-xl border ${cardBg} p-4 text-xs`}>
          {settings.manual ? (
            <div className="space-y-4">
              <div>
                <div className="flex justify-between mb-1"><label>{t('simpleValidation.batchSize')}</label><span className="font-mono">{settings.batchSize}</span></div>
                <input type="range" min={1} max={200} value={settings.batchSize} aria-label={t('simpleValidation.batchSize')} onChange={e => onSettingsChange({ ...settings, batchSize: Number(e.target.value) })} className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none" />
              </div>
              <div>
                <div className="flex justify-between mb-1"><label>{t('simpleValidation.pauseMs')}</label><span className="font-mono">{settings.pauseMs}</span></div>
                <input type="range" min={0} max={60000} step={1000} value={settings.pauseMs} aria-label={t('simpleValidation.pauseMs')} onChange={e => onSettingsChange({ ...settings, pauseMs: Number(e.target.value) })} className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none" />
                <div className="text-[9px] opacity-40 mt-1">{t('simpleValidation.manualDelay')}</div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between opacity-80">
              <span>{t('simpleValidation.autoOptimization')}</span>
              <span className="bg-green-100 dark:bg-green-900/30 text-green-700 px-2 py-0.5 rounded text-[10px]">{t('simpleValidation.enabled')}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
