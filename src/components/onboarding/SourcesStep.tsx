/**
 * Onboarding step 1: pick data sources. One tab per entity type (Models, MCP,
 * Skills) so it is clear that all three get configured here.
 *
 * The active tab lives in the wizard, not here, so it survives moving to
 * another step and back.
 */
import { useTranslation } from 'react-i18next';
import { CheckCircle } from 'lucide-react';
import { SourceCategoryTabs } from '../SourceCategoryTabs';
import { NeedsKeyBadge } from '../settings/data-sources/NeedsKeyBadge';
import { EntitySourceCategory, getSourceCategorySummary } from '../../services/sources/entitySources';
import { OnboardingSources } from './useOnboardingSources';
import { sortOnboardingSources } from './onboardingLogic';
import { BG_CARD as bgCard } from './styles';

interface SourcesStepProps {
    sources: OnboardingSources;
    category: EntitySourceCategory;
    setCategory: (category: EntitySourceCategory) => void;
}

export function SourcesStep({ sources, category, setCategory }: SourcesStepProps) {
    const { t } = useTranslation();
    const summary = getSourceCategorySummary(category);
    const all = sources.getSources(category);
    const selectable = all.filter(source => source.isSelectable);

    const needKey = selectable.filter(source => sources.needsKey(category, source)).length;

    // Planned sources are never switched.
    const bulkButton = (value: boolean, label: string) => (
        <button
            type="button"
            onClick={() => sources.setSources(category, all, value)}
            disabled={selectable.every(source => sources.isSelected(category, source) === value)}
            className="rounded-md px-2.5 py-1 text-[11px] font-medium text-text-secondary transition-colors hover:bg-accent/10 hover:text-accent disabled:pointer-events-none disabled:opacity-40"
        >
            {label}
        </button>
    );

    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-lg font-semibold mb-2">{t('onboarding.sourcesTitle')}</h3>
                <p className="text-sm text-text-secondary mb-4">{t('onboarding.sourcesDesc')}</p>
            </div>

            <div>
                <SourceCategoryTabs activeCategory={category} onChange={setCategory} />
                <div
                    id={`source-panel-${category}`}
                    role="tabpanel"
                    className={`rounded-b-xl rounded-se-xl border p-4 ${bgCard}`}
                >
                    <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div className="min-w-0">
                            <h4 className="font-medium">{sources.title(category)}</h4>
                            <p className="mt-1 text-xs text-text-subtle">
                                {t('settings.dataSources.dedupe', { defaultValue: 'Duplicates: {{rule}}', rule: summary.dedupeStrategy })}
                            </p>
                        </div>
                        <div className="flex flex-shrink-0 flex-col items-start gap-2 md:items-end">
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
                        {sortOnboardingSources(all, source => sources.isSelected(category, source)).map(source => {
                            const isSelected = sources.isSelected(category, source);
                            return (
                                <button
                                    key={source.key}
                                    type="button"
                                    role="checkbox"
                                    aria-checked={isSelected}
                                    disabled={!source.isSelectable}
                                    onClick={() => sources.setSources(category, [source], !isSelected)}
                                    className={`p-4 rounded-lg border-2 text-start transition-all duration-200 ${!source.isSelectable
                                        ? 'border-border bg-bg-input/30 opacity-60 cursor-not-allowed'
                                        : isSelected ? 'border-accent bg-accent/10' : 'border-border hover:border-accent bg-bg-input/50'}`}
                                >
                                    <div className="flex items-start justify-between">
                                        <div className="flex-1 min-w-0">
                                            <div className="font-semibold text-sm flex items-center gap-2 text-text">
                                                {source.label}
                                                {!source.isSelectable && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-input text-text-subtle uppercase tracking-wide">
                                                        {t('settings.dataSources.soon', { defaultValue: 'Soon' })}
                                                    </span>
                                                )}
                                                {sources.needsKey(category, source) && <NeedsKeyBadge />}
                                            </div>
                                            <div className={`text-xs mt-1 ${isSelected ? 'text-text-secondary' : 'text-text-subtle'}`}>{source.description}</div>
                                        </div>
                                        {isSelected && <CheckCircle size={16} className="text-accent" />}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
}
