/**
 * Onboarding step 5: summary of what was selected (sources per entity type
 * and the local AI status) before the first sync starts.
 */
import { useTranslation } from 'react-i18next';
import { CheckCircle, AlertCircle } from 'lucide-react';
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
    const {
        selectedSources,
        selectedMcpSources,
        selectedSkillSources,
        dataSources,
        onboardingMcpSources,
        onboardingSkillSources,
    } = sources;

    return (
        <div className="space-y-4">
            <div className="text-center py-8">
                <CheckCircle size={64} className="text-green-500 mx-auto mb-4" />
                <h3 className="text-xl font-semibold mb-2">{t('onboarding.completionTitle')}</h3>
                <p className="text-sm text-zinc-500 mb-6">
                    {t('onboarding.completionDesc')}
                </p>

                <div className={`rounded-xl border p-4 ${bgCard} text-left max-w-md mx-auto`}>
                    <h4 className="font-medium mb-2">{t('onboarding.selectedSources', { defaultValue: 'Selected Sources' })} <span className="text-xs opacity-60">— {t('entityTabs.models', { defaultValue: 'Models' })}</span></h4>
                    <ul className="text-sm text-zinc-500 space-y-1">
                        {Object.entries(selectedSources)
                            .filter(([key, enabled]) => enabled && key !== 'apiDiscovery' && key !== 'localDiscovery')
                            .map(([key]) => {
                                const source = dataSources.find(s => s.key === key);
                                if (!source) return null;
                                return (
                                    <li key={key} className="flex items-center gap-2">
                                        <CheckCircle size={14} className="text-green-500" />
                                        {source.label} <span className="text-xs opacity-70">({t('onboarding.status.readyToSync')})</span>
                                    </li>
                                );
                            })}
                    </ul>

                    {(() => {
                        const selectedMcp = onboardingMcpSources.filter(s => s.isSelectable && selectedMcpSources[s.key]);
                        if (selectedMcp.length === 0) return null;
                        return (
                            <>
                                <h4 className="font-medium mb-2 mt-4">{t('onboarding.selectedSources', { defaultValue: 'Selected Sources' })} <span className="text-xs opacity-60">— {t('entityTabs.mcp', { defaultValue: 'MCP Servers' })}</span></h4>
                                <ul className="text-sm text-zinc-500 space-y-1">
                                    {selectedMcp.map(source => (
                                        <li key={source.key} className="flex items-center gap-2">
                                            <CheckCircle size={14} className="text-green-500" />
                                            {source.label} <span className="text-xs opacity-70">({t('onboarding.status.readyToSync')})</span>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        );
                    })()}

                    {(() => {
                        const selectedSkill = onboardingSkillSources.filter(s => s.isSelectable && selectedSkillSources[s.key]);
                        if (selectedSkill.length === 0) return null;
                        return (
                            <>
                                <h4 className="font-medium mb-2 mt-4">{t('onboarding.selectedSources', { defaultValue: 'Selected Sources' })} <span className="text-xs opacity-60">— {t('entityTabs.skills', { defaultValue: 'Skills' })}</span></h4>
                                <ul className="text-sm text-zinc-500 space-y-1">
                                    {selectedSkill.map(source => (
                                        <li key={source.key} className="flex items-center gap-2">
                                            <CheckCircle size={14} className="text-green-500" />
                                            {source.label} <span className="text-xs opacity-70">({t('onboarding.status.readyToSync')})</span>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        );
                    })()}

                    {enableOllama && (
                        <>
                            <h4 className="font-medium mb-2 mt-4">{t('onboarding.localAIStatus')}</h4>
                            <div className="text-sm text-zinc-500 flex items-center gap-2">
                                {ollamaStatus === 'running' ? (
                                    <CheckCircle size={14} className="text-green-500" />
                                ) : (
                                    <AlertCircle size={14} className="text-amber-500" />
                                )}
                                Ollama ({ollamaStatus === 'running' ? t('onboarding.status.connected') : t('onboarding.status.notConnected')})
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
