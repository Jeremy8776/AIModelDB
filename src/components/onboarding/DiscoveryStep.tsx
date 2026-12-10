/**
 * Onboarding step 4: AI discovery. Toggles cloud and local discovery and takes
 * optional LLM provider keys. A provider card reads as "has key" when a key is
 * typed here or already saved in settings.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { BG_INPUT as bgInput } from './styles';

interface DiscoveryStepProps {
    selectedSources: Record<string, boolean>;
    toggleSource: (key: string) => void;
    llmApiKeys: Record<string, string>;
    setLlmApiKeys: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}

export function DiscoveryStep({ selectedSources, toggleSource, llmApiKeys, setLlmApiKeys }: DiscoveryStepProps) {
    const { t } = useTranslation();
    const { settings } = useSettings();

    return (
        <div className="space-y-4">
            <div>
                <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
                    {t('onboarding.discovery.title')}
                    <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-400 rounded-full uppercase">{t('onboarding.discovery.alpha')}</span>
                </h3>
                <p className="text-sm text-zinc-500 mb-4">
                    {t('onboarding.discovery.desc')}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                    <div className={`p-4 rounded-lg border border-zinc-700 bg-zinc-900/30`}>
                        <label className="flex items-start gap-3 cursor-pointer">
                            <div className="relative flex items-center mt-0.5">
                                <input
                                    type="checkbox"
                                    checked={selectedSources.apiDiscovery}
                                    onChange={() => toggleSource('apiDiscovery')}
                                    className="sr-only"
                                />
                                <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${selectedSources.apiDiscovery
                                    ? 'bg-accent border-accent'
                                    : 'border-zinc-600 bg-zinc-800'
                                    }`}>
                                    {selectedSources.apiDiscovery && <CheckCircle size={12} className="text-white" />}
                                </div>
                            </div>
                            <div className="flex-1">
                                <div className={`text-sm font-medium ${selectedSources.apiDiscovery ? 'text-white' : 'text-zinc-300'}`}>
                                    {t('onboarding.discovery.apiTitle', 'AI Cloud Discovery')}
                                </div>
                                <div className="text-xs text-zinc-500 mt-0.5">
                                    {t('onboarding.discovery.apiDesc', 'Discover new models using AI providers.')}
                                </div>
                            </div>
                        </label>
                    </div>

                    <div className={`p-4 rounded-lg border border-zinc-700 bg-zinc-900/30`}>
                        <label className="flex items-start gap-3 cursor-pointer">
                            <div className="relative flex items-center mt-0.5">
                                <input
                                    type="checkbox"
                                    checked={selectedSources.localDiscovery}
                                    onChange={() => toggleSource('localDiscovery')}
                                    className="sr-only"
                                />
                                <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${selectedSources.localDiscovery
                                    ? 'bg-accent border-accent'
                                    : 'border-zinc-600 bg-zinc-800'
                                    }`}>
                                    {selectedSources.localDiscovery && <CheckCircle size={12} className="text-white" />}
                                </div>
                            </div>
                            <div className="flex-1">
                                <div className={`text-sm font-medium ${selectedSources.localDiscovery ? 'text-white' : 'text-zinc-300'}`}>
                                    {t('onboarding.discovery.localTitle', 'Local Discovery')}
                                </div>
                                <div className="text-xs text-zinc-500 mt-0.5">
                                    {t('onboarding.discovery.localDesc', 'Find models installed on your machine.')}
                                </div>
                            </div>
                        </label>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                    { key: 'anthropic', name: 'Anthropic', placeholder: 'sk-ant-...', model: 'Claude' },
                    { key: 'openai', name: 'OpenAI', placeholder: 'sk-...', model: 'GPT-4' },
                    { key: 'google', name: 'Google', placeholder: 'AIza...', model: 'Gemini' },
                    { key: 'deepseek', name: 'DeepSeek', placeholder: 'sk-...', model: 'DeepSeek' },
                ].map((provider) => {
                    const hasKey = !!(llmApiKeys[provider.key] || settings.apiConfig?.[provider.key as keyof typeof settings.apiConfig]?.apiKey);
                    return (
                        <div
                            key={provider.key}
                            className={`p-4 rounded-lg border-2 transition-all duration-200 ${hasKey
                                ? 'border-accent bg-accent/10'
                                : 'border-zinc-700 bg-zinc-900/50'
                                }`}
                        >
                            <div className="flex items-center justify-between mb-2">
                                <div className={`font-semibold text-sm ${hasKey ? 'text-white' : 'text-zinc-200'}`}>
                                    {provider.name}
                                </div>
                                {hasKey && (
                                    <CheckCircle size={16} className="text-green-500" />
                                )}
                            </div>
                            <div className={`text-xs mb-2 ${hasKey ? 'text-zinc-300' : 'text-zinc-500'}`}>
                                {provider.model}
                            </div>
                            <input
                                type="password"
                                value={llmApiKeys[provider.key] || ''}
                                onChange={(e) => setLlmApiKeys(prev => ({ ...prev, [provider.key]: e.target.value }))}
                                placeholder={provider.placeholder}
                                className={`w-full rounded border ${bgInput} px-2 py-1.5 text-xs font-mono`}
                            />
                        </div>
                    );
                })}
            </div>

            <p className="text-xs text-zinc-600 text-center mt-4">
                {t('onboarding.discovery.skip')}
            </p>
        </div>
    );
}
