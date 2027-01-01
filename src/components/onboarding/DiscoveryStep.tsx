/**
 * Onboarding step 4: AI discovery, and the question about Google Translate. Local discovery is free; cloud discovery uses a paid
 * provider, so it is off until the user switches it on. Also takes optional provider keys.
 */
import { useTranslation } from 'react-i18next';
import { CheckCircle } from 'lucide-react';
import { SettingToggle } from '../settings/SettingToggle';
import type { WizardChoices } from './onboardingLogic';
import { BG_CARD as bgCard, BG_INPUT as bgInput } from './styles';

interface DiscoveryStepProps {
    choices: WizardChoices;
    onChange: (change: Partial<WizardChoices>) => void;
}

const PROVIDERS = [
    { key: 'anthropic', name: 'Anthropic', placeholder: 'sk-ant-...', model: 'Claude' },
    { key: 'openai', name: 'OpenAI', placeholder: 'sk-...', model: 'GPT' },
    { key: 'google', name: 'Google', placeholder: 'AIza...', model: 'Gemini' },
    { key: 'deepseek', name: 'DeepSeek', placeholder: 'sk-...', model: 'DeepSeek' },
];

export function DiscoveryStep({ choices, onChange }: DiscoveryStepProps) {
    const { t } = useTranslation();

    return (
        <div className="space-y-4">
            <div>
                <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
                    {t('onboarding.discovery.title')}
                    <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-400 rounded-full uppercase">{t('onboarding.discovery.alpha')}</span>
                </h3>
                <p className="text-sm text-text-secondary mb-4">
                    {t('onboarding.discovery.desc')}
                </p>

                <div className={`p-4 rounded-lg border space-y-4 ${bgCard}`}>
                    <SettingToggle
                        title={t('onboarding.discovery.localTitle', 'Local Discovery')}
                        description={t('onboarding.discovery.localDesc', 'Find models installed on your machine.')}
                        checked={choices.dataSources.localDiscovery}
                        onChange={localDiscovery => onChange({ dataSources: { ...choices.dataSources, localDiscovery } })}
                    />
                    <SettingToggle
                        title={t('onboarding.discovery.apiTitle', 'AI Cloud Discovery')}
                        description={t('settings.apiConfig.apiDiscovery.costDescription', { defaultValue: 'Each sync asks your AI provider for new models. Your provider may charge for this.' })}
                        checked={choices.aiDiscoveryEnabled}
                        onChange={aiDiscoveryEnabled => onChange({ aiDiscoveryEnabled })}
                    />
                </div>
                <div className={`mt-4 p-4 rounded-lg border ${bgCard}`}>
                    <SettingToggle
                        title={t('onboarding.discovery.translateTitle', { defaultValue: 'Translate Chinese, Japanese and Korean texts into English?' })}
                        description={t('settings.dataSources.translateDesc')}
                        checked={choices.translateWithGoogle}
                        onChange={translateWithGoogle => onChange({ translateWithGoogle })}
                    />
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {PROVIDERS.map((provider) => {
                    const apiKey = choices.llmApiKeys[provider.key] || '';
                    return (
                        <div
                            key={provider.key}
                            className={`p-4 rounded-lg border-2 transition-all duration-200 ${apiKey ? 'border-accent bg-accent/10' : 'border-border bg-bg-input/50'}`}
                        >
                            <div className="flex items-center justify-between mb-2">
                                <div className="font-semibold text-sm text-text">{provider.name}</div>
                                {apiKey && <CheckCircle size={16} className="text-green-500" />}
                            </div>
                            <div className="text-xs mb-2 text-text-subtle">{provider.model}</div>
                            <input
                                type="password"
                                autoComplete="off"
                                value={apiKey}
                                onChange={(e) => onChange({ llmApiKeys: { ...choices.llmApiKeys, [provider.key]: e.target.value } })}
                                placeholder={provider.placeholder}
                                aria-label={t('settings.apiConfig.fields.enterApiKey', { name: provider.name })}
                                className={`w-full rounded border ${bgInput} px-2 py-1.5 text-xs font-mono`}
                            />
                        </div>
                    );
                })}
            </div>

            <p className="text-xs text-text-subtle text-center mt-4">
                {t('onboarding.discovery.skip')}
            </p>
        </div>
    );
}
