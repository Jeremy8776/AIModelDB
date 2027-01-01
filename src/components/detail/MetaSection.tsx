/**
 * Metadata card of the model detail panel: dates, parameters, benchmarks,
 * per-source stats, analytics, tags and the links to the sources.
 */
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';
import ThemeContext from '../../context/ThemeContext';
import { Model } from '../../types';
import { useSettings } from '../../context/SettingsContext';
import { memoryFit, memoryNeededGb, usesFourBit } from '../../utils/memoryFit';
import { capabilitiesOf } from '../../utils/modelCapabilities';
import { Badge } from '../UI';
import { LastConfirmed } from './LastConfirmed';
import { capabilityLabel, FIT_COLOR, fitLabel, retirementText } from '../modelFacts';
import { fmtDate, kfmt } from '../../utils/format';
import { formatReleaseDate } from '../../utils/pricing';
import { SourceLinks } from './SourceLinks';
import { TEXT_SUBTLE as textSubtle } from './styles';

export function MetaSection({ model }: { model: Model }) {
  const { theme } = useContext(ThemeContext);
  const { t } = useTranslation();
  const { settings } = useSettings();
  const capabilities = capabilitiesOf(model);
  const neededGb = memoryNeededGb(model);
  const fit = memoryFit(model, settings.memoryGb);

  return (
    <section className={`mt-4 rounded-xl border border-border p-4 text-sm`}>
      <div className="mb-2 flex items-center gap-2">
        <Info className="size-4" />
        <strong className="text-sm">{t('detailPanel.meta.title')}</strong>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <span className={textSubtle}>{t('detailPanel.meta.updated')}</span>
          <div>{fmtDate(model.updated_at)}</div>
        </div>
        <div>
          <span className={textSubtle}>{t('detailPanel.meta.released')}</span>
          <div>{formatReleaseDate(model)}</div>
        </div>
        {model.parameters && (
          <div>
            <span className={textSubtle}>{t('detailPanel.meta.parameters')}</span>
            <div>{model.parameters}</div>
          </div>
        )}
        {model.context_window && (
          <div>
            <span className={textSubtle}>{t('detailPanel.meta.context')}</span>
            <div>{model.context_window}</div>
          </div>
        )}
        {!!model.max_output && (
          <div>
            <span className={textSubtle}>{t('detailPanel.meta.maxOutput', { defaultValue: 'Longest answer' })}</span>
            <div>{t('detailPanel.meta.tokens', { defaultValue: '{{total}} tokens', total: model.max_output.toLocaleString() })}</div>
          </div>
        )}
        {model.knowledge_cutoff && (
          <div>
            <span className={textSubtle}>{t('detailPanel.meta.knowledge', { defaultValue: 'Trained on data until' })}</span>
            <div>{fmtDate(model.knowledge_cutoff)}</div>
          </div>
        )}
        {capabilities.length > 0 && (
          <div>
            <span className={textSubtle}>{t('detailPanel.meta.canDo', { defaultValue: 'Supports' })}</span>
            <div>{capabilities.map(capability => capabilityLabel(capability, t)).join(', ')}</div>
          </div>
        )}
        {neededGb !== null && (
          <div>
            <span className={textSubtle}>{t('detailPanel.meta.memory', { defaultValue: 'Memory to run it (estimate)' })}</span>
            <div>
              {usesFourBit(model)
                ? t('detailPanel.meta.memoryFourBit', { defaultValue: 'About {{needed}} GB at 4-bit', needed: Math.ceil(neededGb) })
                : t('detailPanel.meta.memorySixteenBit', { defaultValue: 'About {{needed}} GB at 16-bit', needed: Math.ceil(neededGb) })}
              {fit && <span className={`ms-2 rounded px-1.5 py-0.5 text-xs font-medium ${FIT_COLOR[fit]}`}>{fitLabel(fit, t)}</span>}
            </div>
          </div>
        )}
        {(model.retirements ?? []).filter(entry => entry.date).map(entry => (
          <div key={entry.host}>
            <span className={textSubtle}>{entry.host}</span>
            <div className="text-amber-700 dark:text-amber-400">{retirementText(entry, t)}</div>
          </div>
        ))}
      </div>

      {model.benchmarks && model.benchmarks.length > 0 && (
        <div className="mt-3">
          <div className={`text-xs font-medium mb-1 ${textSubtle}`}>{t('detailPanel.meta.benchmarks')}</div>
          <div className="space-y-1">
            {model.benchmarks.slice(0, 6).map((b, i) => (
              <div key={i} className={`flex justify-between rounded-md px-2 py-1 border border-border`}>
                <div className="truncate pe-2">{b.name}</div>
                <div className="text-end text-xs opacity-80">{b.score}{b.unit ? ` ${b.unit}` : ''}{b.source ? ` • ${b.source}` : ''}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {model.source_stats && Object.keys(model.source_stats).length > 0 && (
        <div className="mt-3">
          <div className={`text-xs font-medium mb-1 ${textSubtle}`}>{t('detailPanel.meta.perSource', 'Per-source stats')}</div>
          <div className="space-y-1">
            {Object.entries(model.source_stats).map(([src, stats]) => (
              <div key={src} className="flex items-center justify-between rounded-md px-2 py-1 border border-border text-xs">
                <span className="font-mono truncate pe-2">{src}</span>
                <span className="text-end opacity-80 tabular-nums">
                  {stats?.downloads != null && t('detailPanel.downloadTotal', { defaultValue: '{{total}} downloads', total: kfmt(stats.downloads) })}
                  {stats?.downloads != null && stats?.updated_at && <span className="opacity-50"> · </span>}
                  {stats?.updated_at && <>{fmtDate(stats.updated_at)}</>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {model.analytics && Object.keys(model.analytics).length > 0 && (
        <div className="mt-3">
          <div className={`text-xs font-medium mb-1 ${textSubtle}`}>{t('detailPanel.meta.analytics')}</div>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(model.analytics)
              .filter(([_, v]) => v != null && v !== '')
              .slice(0, 6)
              .map(([k, v]) => (
                <div key={k} className={`rounded-md px-2 py-1 border ${theme === 'dark' ? 'border-zinc-800' : 'border-zinc-200'}`}>
                  <div className="text-[11px] opacity-70">
                    {k.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                  </div>
                  <div className="text-sm">{String(v)}</div>
                </div>
              ))}
          </div>
        </div>
      )}

      <div className="mt-6 space-y-5">
        {/* Tags */}
        {model.tags && model.tags.length > 0 && (
          <div>
            <div className={`text-[10px] font-bold uppercase tracking-widest mb-2.5 ${textSubtle} opacity-60`}>
              {t('detailPanel.tags', 'Model Tags')}
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pe-1 scrollbar-thin">
              {model.tags.map(tag => <Badge key={tag}>{tag}</Badge>)}
            </div>
          </div>
        )}

        <div>
          <SourceLinks model={model} />
          <LastConfirmed kind="models" record={model} />
        </div>
      </div>
    </section>
  );
}
