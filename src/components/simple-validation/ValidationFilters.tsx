/**
 * Left column of the validation window: which records to validate (maker, missing fields, a
 * limit and the order that decides who falls inside it).
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Filter, Search, X } from 'lucide-react';
import type { TargetFilter, TargetOrder } from '../../services/validationTargets';
import type { MissingField } from '../../utils/missingFields';

/** A first run is small: the user sees what it does before it costs much. */
export const DEFAULT_LIMIT = 25;
const bgInput = 'border border-border bg-input text-text';
const cardBg = 'bg-card border-border';

interface ValidationFiltersProps {
  filter: TargetFilter;
  onChange: (filter: TargetFilter) => void;
  /** Every maker in the database, sorted. */
  providers: string[];
  /** Records that match, before the limit. */
  matches: number;
}

export function ValidationFilters({ filter, onChange, providers, matches }: ValidationFiltersProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const availableProviders = useMemo(
    () => providers.filter(p => p.toLowerCase().includes(search.toLowerCase())),
    [providers, search]
  );

  const pickProvider = (provider: string) => {
    onChange({ ...filter, provider });
    setSearch('');
  };
  const toggleMissingField = (field: MissingField) => onChange({
    ...filter,
    missing: filter.missing.includes(field) ? filter.missing.filter(f => f !== field) : [...filter.missing, field],
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 mb-1">
        <Filter className="size-4 text-violet-500" />
        <h3 className="text-sm font-semibold uppercase tracking-wide opacity-80">{t('simpleValidation.filtersScope')}</h3>
      </div>

      <div className={`flex-1 p-4 rounded-xl border ${cardBg} shadow-sm space-y-5`}>

        {/* 1. Filters */}
        <div className="space-y-3">
          <label className="text-xs font-bold opacity-60 uppercase tracking-wider">{t('simpleValidation.filterCandidates')}</label>

          {/* Provider Filter with Search */}
          <div>
            <div className="text-[10px] uppercase opacity-50 mb-1.5 flex justify-between">
              <span>{t('table.provider')}</span>
              {filter.provider !== 'all' && (
                <button onClick={() => { pickProvider('all'); }} className="text-violet-500 hover:underline">{t('common.clear')}</button>
              )}
            </div>
            <div className="relative">
              <span className="absolute start-3 top-2.5 text-zinc-500"><Search className="size-3.5" /></span>

              {filter.provider === 'all' ? (
                <div className="relative">
                  <input
                    type="text"
                    placeholder={t('table.search') + "..."}
                    value={search}
                    aria-label={t('table.provider')}
                    onChange={e => setSearch(e.target.value)}
                    className={`w-full ${bgInput} rounded-lg py-2 ps-9 pe-3 text-xs`}
                  />
                  {search && availableProviders.length > 0 && (
                    <div className="absolute z-10 w-full mt-1 max-h-40 overflow-auto rounded-lg border border-border bg-card shadow-lg">
                      {availableProviders.map(p => (
                        <button
                          key={p}
                          onClick={() => { pickProvider(p); }}
                          className="w-full text-start px-3 py-2 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <button type="button"
                  onClick={() => pickProvider('all')}
                  className={`w-full ${bgInput} rounded-lg py-2 ps-9 pe-3 text-xs flex items-center justify-between cursor-pointer hover:opacity-80`}
                >
                  <span className="font-medium text-violet-500">{filter.provider}</span>
                  <X className="size-3 opacity-50" />
                </button>
              )}
            </div>
          </div>

          {/* Missing Fields Filter */}
          <div className="flex flex-wrap gap-2 mt-4">
            {([
              { id: 'parameters', label: t('simpleValidation.missingFields.parameters') },
              { id: 'license', label: t('simpleValidation.missingFields.license') },
              { id: 'release_date', label: t('simpleValidation.missingFields.date') },
              { id: 'description', label: t('simpleValidation.missingFields.description') },
              { id: 'context_window', label: t('comparison.technical.context') },
            ] as { id: MissingField; label: string }[]).map(f => (
              <button
                key={f.id}
                onClick={() => toggleMissingField(f.id)}
                className={`text-[10px] px-2.5 py-1 rounded-full border transition-all ${filter.missing.includes(f.id)
                  ? 'bg-violet-500 text-white border-violet-600'
                  : 'bg-transparent border-zinc-300 dark:border-zinc-700 opacity-60 hover:opacity-100'
                  }`}
              >
                {t('simpleValidation.missing')} {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-px bg-zinc-200 dark:bg-zinc-800" />

        {/* 2. Scope & Limit (No Sorting) */}
        <div className="space-y-3">
          <div className="flex justify-between items-center">
            <label className="text-xs font-bold opacity-60 uppercase tracking-wider">{t('simpleValidation.validationScope')}</label>
            <span className="text-[10px] opacity-50">{t('simpleValidation.matchingFilters', { count: matches })}</span>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-100 dark:bg-zinc-900/50 rounded-lg">
            <button
              onClick={() => onChange({ ...filter, limit: null })}
              className={`text-xs font-medium py-1.5 px-3 rounded-md transition-all ${filter.limit === null ? 'bg-white dark:bg-zinc-800 shadow-sm text-violet-600' : 'opacity-60 hover:opacity-100'}`}
            >
              {t('simpleValidation.allMatches')}
            </button>
            <button
              onClick={() => onChange({ ...filter, limit: filter.limit ?? DEFAULT_LIMIT })}
              className={`text-xs font-medium py-1.5 px-3 rounded-md transition-all ${filter.limit !== null ? 'bg-white dark:bg-zinc-800 shadow-sm text-violet-600' : 'opacity-60 hover:opacity-100'}`}
            >
              {t('simpleValidation.limitCount')}
            </button>
          </div>

          {filter.limit !== null && (
            <div className="pt-2 animate-in fade-in slide-in-from-top-1 space-y-3">
              {/* Limit Slider */}
              <div>
                <div className="flex items-center gap-3">
                  <input
                    type="range" min={1} max={Math.max(1, Math.min(200, matches))}
                    value={filter.limit} onChange={e => onChange({ ...filter, limit: parseInt(e.target.value) })}
                    aria-label={t('simpleValidation.limitCount')}
                    className="flex-1 accent-violet-500 h-1.5 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer"
                  />
                  <div className={`w-12 text-center text-xs font-mono font-bold`}>{filter.limit}</div>
                </div>
                <div className="text-[10px] text-center opacity-40 mt-1">{t('simpleValidation.limitApplied')}</div>
              </div>

              {/* Ordering Selection */}
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase font-bold opacity-60">{t('simpleValidation.prioritizeBy')}</label>
                <select
                  value={filter.order}
                  aria-label={t('simpleValidation.prioritizeBy')}
                  onChange={(e) => onChange({ ...filter, order: e.target.value as TargetOrder })}
                  className={`w-full ${bgInput} text-xs rounded-lg p-2 outline-none focus:ring-1 focus:ring-violet-500`}
                >
                  <option value="popular">{t('simpleValidation.ordering.popular', { defaultValue: 'Most downloads first' })}</option>
                  <option value="incomplete">{t('simpleValidation.ordering.incomplete')}</option>
                  <option value="recent">{t('simpleValidation.ordering.recent')}</option>
                  <option value="oldest">{t('simpleValidation.ordering.oldest')}</option>
                </select>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
