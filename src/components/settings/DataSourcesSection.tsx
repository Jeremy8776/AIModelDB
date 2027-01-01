/**
 * Settings > Data sources: Sync Now, incremental sync, translation, and the sources of each list. The
 * cards and the rules about keys live in `./data-sources/`.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Database, RefreshCw, Check } from 'lucide-react';
import { useSettings, type Settings } from '../../context/SettingsContext';
import { SourceCategoryTabs } from '../SourceCategoryTabs';
import {
  EntitySourceCategory,
  getSourceCategorySummary,
  getSourcesForSurface,
} from '../../services/sources/entitySources';
import { isMissingKey } from './data-sources/sourceKeys';
import { SourceCard } from './data-sources/SourceCard';
import { SettingToggle } from './SettingToggle';

interface DataSourcesSectionProps {
  /** Starts the sync of all three lists. */
  onSync: () => void;
  onCancelSync?: () => void;
  isSyncing: boolean;
  addConsoleLog: (msg: string) => void;
  onOpenApiConfig: (providerKey: string) => void;
}

const DONE_MS = 2000;

/** True for a short time after the work has ended. */
function useJustFinished(isBusy: boolean): boolean {
  const wasBusy = useRef(isBusy);
  const [isShown, setIsShown] = useState(false);
  useEffect(() => {
    const hasEnded = wasBusy.current && !isBusy;
    wasBusy.current = isBusy;
    setIsShown(hasEnded);
    if (!hasEnded) return;
    const timer = setTimeout(() => setIsShown(false), DONE_MS);
    return () => clearTimeout(timer);
  }, [isBusy]);
  return isShown;
}

const CARD = 'border-border bg-bg-card text-text';

const SETTINGS_FIELD = { models: 'dataSources', mcp: 'mcpSources', skills: 'skillSources' } as const satisfies Record<EntitySourceCategory, keyof Settings>;

export function DataSourcesSection({ onSync, onCancelSync, isSyncing, addConsoleLog, onOpenApiConfig }: DataSourcesSectionProps) {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();
  const isDone = useJustFinished(isSyncing);
  const [category, setCategory] = useState<EntitySourceCategory>('models');

  const enabledMap: Record<string, boolean> = settings[SETTINGS_FIELD[category]] || {};
  const isEnabled = (key: string) => enabledMap[key] ?? false;
  const sources = getSourcesForSurface('settings', category);
  const selectable = sources.filter(source => source.isSelectable);
  const summary = getSourceCategorySummary(category);
  const needKey = selectable.filter(source => isMissingKey(category, source.key, settings)).length;

  const title = {
    models: t('settings.dataSources.availableSources'),
    mcp: t('settings.dataSources.mcpSources', { defaultValue: 'MCP Server Sources' }),
    skills: t('settings.dataSources.skillSources', { defaultValue: 'Skill Sources' }),
  }[category];

  /** Saves only the named sources, so another change made at the same time is kept. */
  const setSources = (keys: string[], value: boolean) => {
    const field = SETTINGS_FIELD[category];
    void saveSettings(current => ({ [field]: { ...current[field], ...Object.fromEntries(keys.map(key => [key, value])) } }));
  };

  const bulkButton = (value: boolean, label: string) => (
    <button
      type="button"
      onClick={() => setSources(selectable.map(source => source.key), value)}
      disabled={selectable.every(source => isEnabled(source.key) === value)}
      className="rounded-md px-2.5 py-1 text-[11px] font-medium text-text-secondary transition-colors hover:bg-accent/10 hover:text-accent disabled:pointer-events-none disabled:opacity-40"
    >
      {label}
    </button>
  );

  const handleSync = () => {
    addConsoleLog('Starting data source sync...');
    onSync();
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
          <Database size={20} className="text-text-secondary" />
          {t('settings.dataSources.title')}
        </h3>
        <p className="text-sm text-text-secondary">
          {t('settings.dataSources.description')}
        </p>
      </div>

      {/* Sync Button */}
      <div className={`rounded-xl border p-4 ${CARD}`}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h4 className="font-medium">{t('settings.dataSources.syncModels')}</h4>
            <p className="text-sm text-text-secondary">
              {t('settings.dataSources.syncModelsDesc')}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
          {onCancelSync && (
            <button type="button" onClick={onCancelSync} className="rounded-lg border border-border px-4 py-2 font-medium hover:bg-bg-input">
              {t('header.cancelSync', { defaultValue: 'Cancel sync' })}
            </button>
          )}
          <button
            id="sync-now-btn"
            onClick={handleSync}
            disabled={isSyncing}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${isSyncing
              ? 'opacity-60 cursor-not-allowed'
              : 'bg-accent hover:bg-accent-dark text-white'
              }`}
          >
            {isSyncing ? (
              <>
                <RefreshCw size={16} className="animate-spin" />
                {t('settings.dataSources.syncing')}
              </>
            ) : isDone ? (
              <>
                <Check size={16} />
                {t('settings.dataSources.done')}
              </>
            ) : (
              <>
                <RefreshCw size={16} />
                {t('settings.dataSources.syncNow')}
              </>
            )}
          </button>
          </div>
        </div>
        <SettingToggle
          title={t('settings.dataSources.incremental', { defaultValue: 'Incremental sync' })}
          description={t('settings.dataSources.incrementalDesc', { defaultValue: 'Only fetch what changed since each source last synced, newest first. A full refresh still runs automatically every 14 days.' })}
          checked={settings.incrementalSync !== false}
          onChange={incrementalSync => saveSettings({ incrementalSync })}
        />
        <div className="mt-4">
          <SettingToggle
            title={t('settings.dataSources.translate', { defaultValue: 'Translate with Google' })}
            description={t('settings.dataSources.translateDesc')}
            checked={settings.translateWithGoogle}
            onChange={translateWithGoogle => saveSettings({ translateWithGoogle })}
          />
        </div>
      </div>

      <div>
        <SourceCategoryTabs activeCategory={category} onChange={setCategory} />
        <div
          id={`source-panel-${category}`}
          role="tabpanel"
          className={`rounded-b-xl rounded-se-xl border p-4 ${CARD}`}
        >
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0">
              <h4 className="font-medium">{title}</h4>
              <p className="mt-1 text-xs text-text-subtle">
                {t('settings.dataSources.dedupe', { defaultValue: 'Duplicates: {{rule}}', rule: summary.dedupeStrategy })}
              </p>
            </div>
            <div className="flex flex-shrink-0 flex-col items-start gap-2 md:items-end">
              {/* Planned ("Soon") sources are never switched. */}
              <div className="flex items-center gap-1">
                {bulkButton(true, t('settings.dataSources.selectAll', { defaultValue: 'Select all' }))}
                {bulkButton(false, t('settings.dataSources.selectNone', { defaultValue: 'Select none' }))}
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] md:justify-end">
                <span className="rounded bg-accent/15 px-2 py-1 text-accent">{t('settings.dataSources.countReady', { defaultValue: '{{total}} ready', total: summary.available - needKey })}</span>
                {needKey > 0 && <span className="rounded bg-bg-input px-2 py-1 text-text-subtle">{t('settings.dataSources.countNeedKey', { defaultValue: '{{total}} need a key', total: needKey })}</span>}
                {summary.planned > 0 && <span className="rounded bg-bg-input px-2 py-1 text-text-subtle">{t('settings.dataSources.countPlanned', { defaultValue: '{{total}} planned', total: summary.planned })}</span>}
                <span className="rounded bg-bg-input px-2 py-1 text-text-subtle">{t('settings.dataSources.countTotal', { defaultValue: '{{total}} total', total: summary.total })}</span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[...sources]
              .sort((a, b) => Number(b.isSelectable) - Number(a.isSelectable)
                || Number(isEnabled(b.key)) - Number(isEnabled(a.key))
                || a.label.localeCompare(b.label))
              .map(source => {
                const enabled = source.isSelectable && isEnabled(source.key);
                return (
                  <SourceCard
                    key={source.key}
                    category={category}
                    source={source}
                    isEnabled={enabled}
                    onToggle={() => setSources([source.key], !enabled)}
                    onOpenApiConfig={onOpenApiConfig}
                  />
                );
              })}
          </div>
        </div>
      </div>
    </div>
  );
}
