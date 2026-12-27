/**
 * Onboarding step 2: local AI. Lets the user enable Ollama, shows whether the
 * service is running, and picks the model used for local validation.
 */
import { useTranslation } from 'react-i18next';
import { CheckCircle, Cpu, RefreshCw, AlertCircle } from 'lucide-react';
import { ThemedSelect } from '../ThemedSelect';
import { SettingToggle } from '../settings/SettingToggle';
import { OnboardingOllama } from './useOnboardingOllama';
import { BG_CARD as bgCard } from './styles';

interface LocalAIStepProps {
    enableOllama: boolean;
    setEnableOllama: (enabled: boolean) => void;
    ollama: OnboardingOllama;
    /** Where the check looks: the saved address, or the default one. */
    baseUrl: string;
    model: string;
    setModel: (model: string) => void;
}

export function LocalAIStep({ enableOllama, setEnableOllama, ollama, baseUrl, model, setModel }: LocalAIStepProps) {
    const { t } = useTranslation();
    const { status: ollamaStatus, models: ollamaModels, check: checkOllamaStatus } = ollama;
    const ollamaModelCount = ollamaModels.length;
    const options = ollamaModels.map(m => ({ value: m.name, label: `${m.name} (${m.details?.parameter_size || t('common.unknown')})` }));
    // A saved model that is not installed here stays visible, so nothing changes unseen.
    if (model && !ollamaModels.some(m => m.name === model)) options.unshift({ value: model, label: model });

    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
                    <Cpu size={20} className="text-amber-500" />
                    {t('onboarding.localAITitle')}
                </h3>
                <div className="text-sm text-zinc-500 space-y-2">
                    <p>
                        {t('onboarding.localAIDesc')}
                    </p>
                </div>
            </div>

            <div className={`rounded-xl border p-4 ${bgCard}`}>
                <SettingToggle
                    title={t('onboarding.enableOllama')}
                    description={t('onboarding.ollamaConnectHint', { address: baseUrl })}
                    checked={enableOllama}
                    onChange={setEnableOllama}
                />

                {enableOllama && (
                    <div className="bg-zinc-900/50 rounded-lg p-4 border border-zinc-800 mt-4">
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-sm font-medium text-zinc-300">{t('onboarding.ollamaStatus')}</span>
                            <div className="flex items-center gap-2">
                                {ollamaStatus === 'checking' && <span className="text-xs text-yellow-500 animate-pulse">{t('onboarding.ollamaChecking')}</span>}
                                {ollamaStatus === 'running' && <span className="flex items-center gap-1 text-xs text-green-400"><CheckCircle size={12} /> {t('onboarding.ollamaRunning')}</span>}
                                {ollamaStatus === 'down' && <span className="flex items-center gap-1 text-xs text-red-400"><AlertCircle size={12} /> {t('onboarding.ollamaDown')}</span>}
                                <button onClick={checkOllamaStatus} aria-label={t('settings.apiConfig.ollama.checkAgain')} className="p-1 hover:bg-zinc-700 rounded text-zinc-400">
                                    <RefreshCw size={14} className={ollamaStatus === 'checking' ? 'animate-spin' : ''} />
                                </button>
                            </div>
                        </div>

                        {ollamaStatus === 'running' && ollamaModelCount > 0 && (
                            <div className="mb-4">
                                <div className="block text-xs font-medium text-zinc-400 mb-1">{t('onboarding.ollamaSelectModel')}</div>
                                <ThemedSelect
                                    value={model}
                                    onChange={setModel}
                                    options={options}
                                    ariaLabel={t('onboarding.ollamaSelectModel')}
                                />
                                <p className="text-[10px] text-zinc-500 mt-1">
                                    {t('onboarding.ollamaModelHint')}
                                </p>
                            </div>
                        )}

                        {ollamaStatus === 'down' && (
                            <div className="text-sm text-zinc-400 mb-2 p-3 bg-red-900/10 border border-red-900/30 rounded">
                                <p className="mb-2 font-medium text-red-400">{t('onboarding.ollamaNotInstalled')}</p>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => window.electronAPI?.openExternal('https://ollama.com/download')}
                                        className="text-xs bg-white text-black font-semibold px-4 py-2 rounded hover:bg-gray-200 transition-colors"
                                    >
                                        {t('settings.apiConfig.ollama.downloadInstaller')}
                                    </button>
                                    <button
                                        onClick={checkOllamaStatus}
                                        className="text-xs bg-zinc-800 text-white px-4 py-2 rounded hover:bg-zinc-700 transition-colors"
                                    >
                                        {t('onboarding.ollamaRunAndCheck')}
                                    </button>
                                </div>
                            </div>
                        )}

                        {ollamaStatus === 'running' && ollamaModelCount === 0 && (
                            <div className="text-sm mb-2 p-3 bg-yellow-900/10 border border-yellow-900/30 rounded text-yellow-200">
                                <p className="mb-2 font-medium">{t('onboarding.ollamaNoModels')}</p>
                                <div className="bg-black/50 p-2 rounded border border-yellow-900/30 font-mono text-xs select-all text-zinc-300 mb-2">
                                    ollama pull llama3
                                </div>
                                <p className="text-xs opacity-70">{t('onboarding.ollamaPullHint')}</p>
                            </div>
                        )}

                        {ollamaStatus === 'running' && ollamaModelCount > 0 && (
                            <div className="p-3 bg-green-900/10 border border-green-900/30 rounded">
                                <div className="text-sm text-green-400 font-medium flex items-center gap-2">
                                    <CheckCircle size={16} />
                                    {t('onboarding.ollamaReady')}
                                </div>
                                <p className="text-xs text-green-500/70 mt-1">{t('onboarding.ollamaFoundModels', { count: ollamaModelCount })}</p>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
