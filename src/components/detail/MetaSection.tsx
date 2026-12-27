/**
 * Metadata card of the model detail panel: dates, parameters, benchmarks,
 * per-source stats, analytics, tags and the credited source links.
 *
 * Tags only show when there is at least one link to show (existing behaviour:
 * both live in the same block).
 */
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { Info, ExternalLink } from 'lucide-react';
import ThemeContext from '../../context/ThemeContext';
import { Model } from '../../types';
import { Badge } from '../UI';
import { fmtDate, kfmt } from '../../utils/format';
import { handleExternalLink, safeHref, unlinkedSources, resolveDisplayLinks } from '../../utils/external-links';
import { formatReleaseDate } from '../../utils/pricing';
import { TEXT_SUBTLE as textSubtle } from './styles';

export function MetaSection({ model }: { model: Model }) {
  const { theme } = useContext(ThemeContext);
  const { t } = useTranslation();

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

      {/* Credits & External References */}
      {(() => {
        const displayLinks = resolveDisplayLinks(model);

        if (displayLinks.length === 0) return null;

        return (
          <div className="mt-6 space-y-5">
            {/* Tags */}
            {model.tags && model.tags.length > 0 && (
              <div>
                <div className={`text-[10px] font-bold uppercase tracking-widest mb-2.5 ${textSubtle} opacity-60`}>
                  {t('detailPanel.tags', 'Model Tags')}
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pe-1 scrollbar-thin">
                  {model.tags.map(t => <Badge key={t}>{t}</Badge>)}
                </div>
              </div>
            )}

            {/* Sources & External Links */}
            <div className={`rounded-xl p-4 bg-bg-card`}>
              <div className={`text-[10px] font-bold uppercase tracking-widest mb-3 ${textSubtle} opacity-60`}>
                {t('detailPanel.links.sources', 'Sources & External Links')}
              </div>
              {/* Sources that reported this model but have no link below. A linked source is not repeated. */}
              {unlinkedSources(model.source, displayLinks).length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {unlinkedSources(model.source, displayLinks).map(s => <Badge key={s}>{s}</Badge>)}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {displayLinks.map((btn, i) => (
                  <a
                    key={i}
                    href={safeHref(btn.url)}
                    onClick={(e) => handleExternalLink(e, btn.url)}
                    className={`
                      inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-semibold
                      transition-all hover:scale-105 active:scale-95 hover:shadow-md
                      bg-purple-600/10 text-purple-700 dark:text-purple-300 border-purple-600/20
                      hover:bg-purple-600/20
                    `}
                  >
                    {btn.label} <ExternalLink className="size-3" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
