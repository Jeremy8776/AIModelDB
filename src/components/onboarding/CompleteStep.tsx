/**
 * Onboarding step 5: summary of what was selected (sources per entity type
 * and the local AI status) before the first sync starts.
 */
import { useTranslation } from 'react-i18next';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { NeedsKeyBadge } from '../settings/data-sources/NeedsKeyBadge';
import { OnboardingSources } from './useOnboardingSources';
import { OllamaStatus } from './useOnboardingOllama';
import { BG_CARD as bgCard } from './styles';

interface CompleteStepProps {
    sources: OnboardingSources;
    enableOllama: boolean;
    ollamaStatus: OllamaStatus;
}

export function CompleteStep({ sources, enableOllama, ollamaStatus }: CompleteStepProps) {
    const { t } = useTranslation();

    return (
        <div className="text-center py-8">
            <CheckCircle size={64} className="text-green-500 mx-auto mb-4" />
            <h3 className="text-xl font-semibold mb-2">{t('onboarding.completionTitle')}</h3>
            <p className="text-sm text-text-secondary mb-6">
                {t('onboarding.completionDesc')}
            </p>

            <div className={`rounded-xl border p-4 ${bgCard} text-start max-w-md mx-auto space-y-4`}>
                {(['models', 'mcp', 'skills'] as const).map(category => {
                    const selected = sources.getSelected(category);
                    if (selected.length === 0) return null;
                    return (
                        <div key={category}>
                            <h4 className="font-medium mb-2">
                                {t('onboarding.selectedSources', { defaultValue: 'Selected Sources' })}: {sources.title(category)}
                            </h4>
                            <ul className="text-sm text-text-secondary space-y-1">
                                {selected.map(source => {
                                    const needsKey = sources.needsKey(category, source);
                                    return (
                                        <li key={source.key} className="flex items-center gap-2">
                                            {needsKey ? <AlertCircle size={14} className="text-amber-500" /> : <CheckCircle size={14} className="text-green-500" />}
                                            {source.label}
                                            {needsKey ? <NeedsKeyBadge /> : <span className="text-xs opacity-70">({t('onboarding.status.readyToSync')})</span>}
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    );
                })}

                {enableOllama && (
                    <div>
                        <h4 className="font-medium mb-2">{t('onboarding.localAIStatus')}</h4>
                        <div className="text-sm text-text-secondary flex items-center gap-2">
                            {ollamaStatus === 'running' ? (
                                <CheckCircle size={14} className="text-green-500" />
                            ) : (
                                <AlertCircle size={14} className="text-amber-500" />
                            )}
                            Ollama ({ollamaStatus === 'running' ? t('onboarding.status.connected') : t('onboarding.status.notConnected')})
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
