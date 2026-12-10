/**
 * First-run setup wizard: sources, local AI, API keys, discovery, summary.
 *
 * This file owns the dialog shell, the step counter and the state that must
 * survive moving between steps. Each step's markup is in `./onboarding/`.
 * Nothing is saved until the last step; `handleComplete` writes everything in
 * one `saveSettings` call and always calls `onComplete`, even if saving throws.
 */
import { useDialog } from '../hooks/useDialog';
import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Database, CheckCircle, ArrowRight, ArrowLeft, X } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { EntitySourceCategory } from '../services/sources/entitySources';
import { useOnboardingSources } from './onboarding/useOnboardingSources';
import { useOnboardingOllama } from './onboarding/useOnboardingOllama';
import { buildOnboardingApiConfig } from './onboarding/onboardingLogic';
import { SourcesStep } from './onboarding/SourcesStep';
import { LocalAIStep } from './onboarding/LocalAIStep';
import { ApiKeysStep } from './onboarding/ApiKeysStep';
import { DiscoveryStep } from './onboarding/DiscoveryStep';
import { CompleteStep } from './onboarding/CompleteStep';

interface OnboardingWizardProps {
    isOpen: boolean;
    onClose: () => void;
    onComplete: () => void;
    initialStep?: number;
}

export function OnboardingWizard({ isOpen, onClose, onComplete, initialStep = 1 }: OnboardingWizardProps) {
    const { t } = useTranslation();
    const dialogProps = useDialog();
    const { settings, saveSettings } = useSettings();
    const [step, setStep] = useState(initialStep);
    const [activeSourceCategory, setActiveSourceCategory] = useState<EntitySourceCategory>('models');

    // Reset step when modal re-opens with a new initialStep
    useEffect(() => {
        if (isOpen) {
            setStep(initialStep);
        }
    }, [isOpen, initialStep]);

    const sources = useOnboardingSources(settings, t);
    const { selectedSources, selectedMcpSources, selectedSkillSources, dataSources, toggleSource } = sources;

    const [apiKeys, setApiKeys] = useState({
        artificialAnalysisApiKey: settings?.artificialAnalysisApiKey || '',
        gitHubToken: settings?.gitHubToken || '',
    });
    const [llmApiKeys, setLlmApiKeys] = useState<Record<string, string>>(() => {
        const initialKeys: Record<string, string> = {};
        if (settings?.apiConfig) {
            Object.entries(settings.apiConfig).forEach(([key, cfg]: [string, any]) => {
                if (cfg && cfg.apiKey) {
                    initialKeys[key] = cfg.apiKey;
                }
            });
        }
        return initialKeys;
    });
    const [enableOllama, setEnableOllama] = useState(true);
    const ollama = useOnboardingOllama(step === 2 && isOpen);

    useBodyScrollLock(isOpen);

    const steps = useMemo(() => [
        { num: 1, label: t('onboarding.steps.sources') },
        { num: 2, label: t('onboarding.steps.localAI') },
        { num: 3, label: t('onboarding.steps.apiKeys') },
        { num: 4, label: t('onboarding.steps.discovery') },
        { num: 5, label: t('onboarding.steps.done') }
    ], [t]);

    const bgModal = 'border-border bg-bg text-text';

    // Don't render if not open
    if (!isOpen) return null;

    const sourcesRequiringKeys = dataSources.filter(s => s.requiresKey && selectedSources[s.key]);

    const handleComplete = () => {
        try {
            // Build updated apiConfig
            const updatedApiConfig = buildOnboardingApiConfig(settings.apiConfig, {
                enableOllama,
                ollamaModel: ollama.selectedModel,
                llmApiKeys,
            });

            // Save selected data sources and API keys with VERSION UPGRADE
            saveSettings({
                dataSources: selectedSources as any,
                mcpSources: { ...settings.mcpSources, ...selectedMcpSources },
                skillSources: { ...settings.skillSources, ...selectedSkillSources },
                artificialAnalysisApiKey: apiKeys.artificialAnalysisApiKey,
                gitHubToken: apiKeys.gitHubToken,
                apiConfig: updatedApiConfig,
                configVersion: 2 // Mark as updated to latest version
            });
        } catch (err) {
            console.error("Error completing onboarding:", err);
        } finally {
            onComplete();
        }
    };

    return (
        <div {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
            <div className={`w-full max-w-3xl max-h-[90vh] overflow-hidden rounded-2xl border ${bgModal} shadow-2xl`} onClick={(e) => e.stopPropagation()}>
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-border">
                    <div className="flex items-center gap-3">
                        <Database size={24} className="text-accent" />
                        <div>
                            <h2 className="text-xl font-semibold">{t('onboarding.welcome')}</h2>
                            <p className="text-sm text-zinc-500">{t('onboarding.subtitle')}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="rounded-lg p-2 hover:bg-zinc-800 transition-colors">
                        <X size={18} />
                    </button>
                </div>

                {/* Progress Indicator */}
                <div className="px-6 pt-4">
                    <div className="flex items-center justify-center">
                        {steps.map((s, idx) => (
                            <React.Fragment key={s.num}>
                                <div className="flex flex-col items-center">
                                    <div className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-medium transition-colors ${step >= s.num ? 'bg-accent text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                                        {s.num}
                                    </div>
                                    <span className="text-xs text-zinc-500 mt-2">{s.label}</span>
                                </div>
                                {idx < steps.length - 1 && (
                                    <div className={`h-1 w-8 mx-2 ${step > s.num ? 'bg-accent' : 'bg-zinc-800'}`} />
                                )}
                            </React.Fragment>
                        ))}
                    </div>
                </div>

                {/* Content */}
                <div className="p-6 overflow-y-auto max-h-[calc(90vh-240px)]">
                    {step === 1 && (
                        <SourcesStep
                            sources={sources}
                            activeSourceCategory={activeSourceCategory}
                            setActiveSourceCategory={setActiveSourceCategory}
                        />
                    )}
                    {step === 2 && (
                        <LocalAIStep enableOllama={enableOllama} setEnableOllama={setEnableOllama} ollama={ollama} />
                    )}
                    {step === 3 && (
                        <ApiKeysStep sourcesRequiringKeys={sourcesRequiringKeys} apiKeys={apiKeys} setApiKeys={setApiKeys} />
                    )}
                    {step === 4 && (
                        <DiscoveryStep
                            selectedSources={selectedSources}
                            toggleSource={toggleSource}
                            llmApiKeys={llmApiKeys}
                            setLlmApiKeys={setLlmApiKeys}
                        />
                    )}
                    {step === 5 && (
                        <CompleteStep sources={sources} enableOllama={enableOllama} ollamaStatus={ollama.status} />
                    )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between p-6 border-t border-border">
                    <button
                        onClick={() => setStep(Math.max(1, step - 1))}
                        disabled={step === 1}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${step === 1
                            ? 'opacity-40 cursor-not-allowed'
                            : 'hover:bg-zinc-800'
                            }`}
                    >
                        <ArrowLeft size={16} />
                        {t('onboarding.back')}
                    </button>

                    <div className="flex gap-2">
                        <button
                            onClick={onClose}
                            className="px-4 py-2 rounded-lg font-medium hover:bg-zinc-800 transition-colors"
                        >
                            {t('onboarding.skip')}
                        </button>

                        {step < 5 ? (
                            <button
                                onClick={() => setStep(step + 1)}
                                className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium bg-accent hover:bg-accent-dark text-white transition-colors"
                            >
                                {t('onboarding.next')}
                                <ArrowRight size={16} />
                            </button>
                        ) : (
                            <button
                                onClick={handleComplete}
                                className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium bg-accent hover:bg-accent-dark text-white transition-colors"
                            >
                                <CheckCircle size={16} />
                                {t('onboarding.startSyncing')}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div >
    );
}
