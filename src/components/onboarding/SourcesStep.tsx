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
import { EntitySourceCategory, getSourceCategorySummary } from '../../services/sources/entitySources';
import { OnboardingSources } from './useOnboardingSources';
import { sortOnboardingSources } from './onboardingLogic';
import { BG_CARD as bgCard } from './styles';

interface SourcesStepProps {
    sources: OnboardingSources;
    activeSourceCategory: EntitySourceCategory;
    setActiveSourceCategory: (category: EntitySourceCategory) => void;
}

export function SourcesStep({ sources, activeSourceCategory, setActiveSourceCategory }: SourcesStepProps) {
    const { t } = useTranslation();
    const {
        getOnboardingSources,
        getSourceCategoryTitle,
        isOnboardingSourceSelected,
        toggleOnboardingSource,
        setAllOnboardingSources,
        allOnboardingSourcesAre,
    } = sources;

    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-lg font-semibold mb-2">{t('onboarding.sourcesTitle')}</h3>
                <p className="text-sm text-zinc-500 mb-4">{t('onboarding.sourcesDesc')}</p>
            </div>

            <div>
                <SourceCategoryTabs activeCategory={activeSourceCategory} onChange={setActiveSourceCategory} />
                <div
                    id={`source-panel-${activeSourceCategory}`}
                    role="tabpanel"
                    className={`rounded-b-xl rounded-tr-xl border p-4 ${bgCard}`}
                >
                    {(() => {
                        const summary = getSourceCategorySummary(activeSourceCategory);
                        const activeSources = getOnboardingSources(activeSourceCategory);
                        const sortedSources = sortOnboardingSources(
                            activeSources,
                            source => isOnboardingSourceSelected(activeSourceCategory, source),
                        );
                        return (
                            <>
                                <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                                    <div className="min-w-0">
                                        <h4 className="font-medium">{getSourceCategoryTitle(activeSourceCategory)}</h4>
                                        <p className="mt-1 text-xs text-zinc-500">
                                            Dedupe: {summary.dedupeStrategy}
                                        </p>
                                    </div>
                                    <div className="flex flex-shrink-0 flex-col items-start gap-2 md:items-end">
                                        {/* Bulk select/deselect the available sources in this category.
                                            Mirrors the Settings panel; planned sources are untouched. */}
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => setAllOnboardingSources(activeSourceCategory, true)}
                                                disabled={allOnboardingSourcesAre(activeSourceCategory, true)}
                                                className="rounded-md px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-accent/10 hover:text-accent disabled:pointer-events-none disabled:opacity-40"
                                            >
                                                {t('settings.dataSources.selectAll', { defaultValue: 'Select all' })}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setAllOnboardingSources(activeSourceCategory, false)}
                                                disabled={allOnboardingSourcesAre(activeSourceCategory, false)}
                                                className="rounded-md px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-accent/10 hover:text-accent disabled:pointer-events-none disabled:opacity-40"
                                            >
                                                {t('settings.dataSources.selectNone', { defaultValue: 'Select none' })}
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 text-[11px] md:justify-end">
                                            <span className="rounded bg-accent/15 px-2 py-1 text-accent">{summary.available} ready</span>
                                            <span className="rounded bg-zinc-900 px-2 py-1 text-zinc-500">{summary.planned} planned</span>
                                            <span className="rounded bg-zinc-900 px-2 py-1 text-zinc-500">{summary.total} total</span>
                                        </div>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {sortedSources.map(source => {
                                        const isSelected = isOnboardingSourceSelected(activeSourceCategory, source);
                                        return (
                                            <button
                                                key={source.key}
                                                disabled={!source.isSelectable}
                                                onClick={() => toggleOnboardingSource(activeSourceCategory, source)}
                                                className={`p-4 rounded-lg border-2 text-left transition-all duration-200 ${!source.isSelectable ? 'border-zinc-800 bg-zinc-900/30 opacity-60 cursor-not-allowed' : isSelected ? 'border-accent bg-accent/10' : 'border-zinc-700 hover:border-zinc-500 bg-zinc-900/50'}`}
                                            >
                                                <div className="flex items-start justify-between">
                                                    <div className="flex-1 min-w-0">
                                                        <div className={`font-semibold text-sm flex items-center gap-2 ${isSelected ? 'text-white' : 'text-zinc-200'}`}>
                                                            {source.label}
                                                            {!source.isSelectable && (
                                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-500 uppercase tracking-wide">
                                                                    {t('settings.dataSources.soon', { defaultValue: 'Soon' })}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className={`text-xs mt-1 ${isSelected ? 'text-zinc-300' : 'text-zinc-500'}`}>{source.description}</div>
                                                    </div>
                                                    {isSelected && <CheckCircle size={16} className="text-accent" />}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </>
                        );
                    })()}
                </div>
            </div>
        </div>
    );
}
