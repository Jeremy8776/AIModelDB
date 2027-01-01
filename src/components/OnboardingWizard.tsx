/**
 * First-run setup wizard: sources, local AI, API keys, discovery, summary.
 *
 * This file owns the dialog shell, the step counter and the choices, which must survive
 * moving between steps. Each step's markup is in `./onboarding/`.
 *
 * Invariants:
 *  - The dialog mounts when it opens, so it always starts from the settings as they are then.
 *  - Nothing is saved until the last step, and then only what the user changed.
 *  - Skip is remembered: the wizard does not open by itself again.
 *  - Escape, the X and a click beside the dialog mean Skip. They ask first when that would
 *    throw away something the user entered.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Database, CheckCircle, ArrowRight, ArrowLeft, X } from 'lucide-react';
import { DEFAULT_OLLAMA_URL } from '../constants/apiProviders';
import { LATEST_CONFIG_VERSION, useSettings } from '../context/SettingsContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useDialog } from '../hooks/useDialog';
import { EntitySourceCategory } from '../services/sources/entitySources';
import { showAlert, showConfirmation } from '../utils/confirmation';
import { useOnboardingSources } from './onboarding/useOnboardingSources';
import { useOnboardingOllama } from './onboarding/useOnboardingOllama';
import { buildWizardChanges, choicesFromSettings, startingChoices, type WizardChoices } from './onboarding/onboardingLogic';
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

export function OnboardingWizard({ isOpen, ...props }: OnboardingWizardProps) {
    return isOpen ? <OnboardingDialog {...props} /> : null;
}

function OnboardingDialog({ onClose, onComplete, initialStep = 1 }: Omit<OnboardingWizardProps, 'isOpen'>) {
    const { t } = useTranslation();
    const { settings, saveSettings } = useSettings();
    const [step, setStep] = useState(initialStep);
    const [category, setCategory] = useState<EntitySourceCategory>('models');
    const [saved] = useState(() => choicesFromSettings(settings));
    const [choices, setChoices] = useState(() => startingChoices(settings));
    /** True after a click or key of the user; a model the check preselects does not count. */
    const [touched, setTouched] = useState(false);
    const [saving, setSaving] = useState(false);
    const [finished, setFinished] = useState(false);

    const change = useCallback((update: Partial<WizardChoices> | ((choices: WizardChoices) => Partial<WizardChoices>)) => {
        setTouched(true);
        setChoices(prev => ({ ...prev, ...(typeof update === 'function' ? update(prev) : update) }));
    }, []);

    const sources = useOnboardingSources(choices, change, settings, t);
    const ollamaUrl = settings.apiConfig?.ollama?.baseUrl || DEFAULT_OLLAMA_URL;
    const ollama = useOnboardingOllama(step === 2, ollamaUrl, ([firstModel]) => {
        if (firstModel) setChoices(prev => (prev.ollamaModel ? prev : { ...prev, ollamaModel: firstModel }));
    });

    // The first sync must read the new settings, so it starts only after they are rendered.
    const onCompleteRef = useRef(onComplete);
    useEffect(() => { onCompleteRef.current = onComplete; });
    useEffect(() => {
        if (finished) onCompleteRef.current();
    }, [finished]);

    const skip = () => {
        void saveSettings({ configVersion: LATEST_CONFIG_VERSION });
        onClose();
    };

    const requestClose = () => {
        if (saving) return;
        if (!touched) {
            skip();
            return;
        }
        showConfirmation({
            title: t('onboarding.leaveTitle', { defaultValue: 'Leave the setup?' }),
            message: t('onboarding.leaveMessage', { defaultValue: 'Your choices here are not saved yet. You can set all of this later in Settings.' }),
            confirmText: t('onboarding.skip'),
            onConfirm: skip,
        });
    };

    const dialogProps = useDialog(undefined, requestClose);
    useBodyScrollLock(true);

    const steps = useMemo(() => [
        { num: 1, label: t('onboarding.steps.sources') },
        { num: 2, label: t('onboarding.steps.localAI') },
        { num: 3, label: t('onboarding.steps.apiKeys') },
        { num: 4, label: t('onboarding.steps.discovery') },
        { num: 5, label: t('onboarding.steps.done') }
    ], [t]);

    const handleComplete = async () => {
        setSaving(true);
        if (!await saveSettings(buildWizardChanges(saved, choices))) {
            showAlert(t('settings.saveFailed', { defaultValue: 'This could not be saved to disk. It works until you close the app.' }), { confirmText: t('common.ok') });
        }
        setFinished(true);
    };

    return (
        <div {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={requestClose}>
            <div className={`w-full max-w-3xl max-h-[90vh] overflow-hidden rounded-2xl border border-border bg-bg text-text shadow-2xl`} onClick={(e) => e.stopPropagation()}>
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-border">
                    <div className="flex items-center gap-3">
                        <Database size={24} className="text-accent" />
                        <div>
                            <h2 className="text-xl font-semibold">{t('onboarding.welcome')}</h2>
                            <p className="text-sm text-zinc-500">{t('onboarding.subtitle')}</p>
                        </div>
                    </div>
                    <button onClick={requestClose} aria-label={t('common.close')} className="rounded-lg p-2 hover:bg-bg-input transition-colors">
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
                        <SourcesStep sources={sources} category={category} setCategory={setCategory} />
                    )}
                    {step === 2 && (
                        <LocalAIStep
                            enableOllama={choices.ollamaEnabled}
                            setEnableOllama={ollamaEnabled => change({ ollamaEnabled })}
                            ollama={ollama}
                            baseUrl={ollamaUrl}
                            model={choices.ollamaModel}
                            setModel={ollamaModel => change({ ollamaModel })}
                        />
                    )}
                    {step === 3 && (
                        <ApiKeysStep selectedSources={[...sources.getSelected('models'), ...sources.getSelected('mcp')]} choices={choices} onChange={change} />
                    )}
                    {step === 4 && (
                        <DiscoveryStep choices={choices} onChange={change} />
                    )}
                    {step === 5 && (
                        <CompleteStep sources={sources} enableOllama={choices.ollamaEnabled} ollamaStatus={ollama.status} />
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
                        <ArrowLeft size={16} className="rtl:rotate-180" />
                        {t('onboarding.back')}
                    </button>

                    <div className="flex gap-2">
                        <button
                            onClick={skip}
                            disabled={saving}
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
                                <ArrowRight size={16} className="rtl:rotate-180" />
                            </button>
                        ) : (
                            <button
                                onClick={handleComplete}
                                disabled={saving}
                                className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium bg-accent hover:bg-accent-dark text-white transition-colors"
                            >
                                <CheckCircle size={16} />
                                {t('onboarding.startSyncing')}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
