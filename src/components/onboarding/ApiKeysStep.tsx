/**
 * Onboarding step 3: optional API keys for the selected sources that need one
 * (GitHub and Artificial Analysis). Shows an "all ready" card when none do.
 */
import { useTranslation } from 'react-i18next';
import { Key, CheckCircle } from 'lucide-react';
import { handleExternalLink } from '../../utils/external-links';
import { OnboardingModelSource } from './useOnboardingSources';
import { BG_CARD as bgCard, BG_INPUT as bgInput } from './styles';

export interface OnboardingApiKeys {
    artificialAnalysisApiKey: string;
    gitHubToken: string;
}

interface ApiKeysStepProps {
    sourcesRequiringKeys: OnboardingModelSource[];
    apiKeys: OnboardingApiKeys;
    setApiKeys: (keys: OnboardingApiKeys) => void;
}

export function ApiKeysStep({ sourcesRequiringKeys, apiKeys, setApiKeys }: ApiKeysStepProps) {
    const { t } = useTranslation();

    return (
        <div className="space-y-4">
            <div>
                <h3 className="text-lg font-semibold mb-2">{t('onboarding.apiKeysTitle')}</h3>
                <p className="text-sm text-zinc-500 mb-4">
                    {sourcesRequiringKeys.length > 0
                        ? t('onboarding.apiKeysDesc')
                        : t('onboarding.apiKeys.noneNeeded')}
                </p>
            </div>

            {sourcesRequiringKeys.length > 0 ? (
                <div className="space-y-4">
                    {sourcesRequiringKeys.map((source) => (
                        <div key={source.key} className={`rounded-xl border p-4 ${bgCard}`}>
                            <div className="flex items-start gap-3 mb-3">
                                <Key size={20} className="text-accent mt-0.5" />
                                <div className="flex-1">
                                    <h4 className="font-medium">{source.label}</h4>
                                    <p className="text-sm text-zinc-500 mt-1">
                                        {source.description}
                                    </p>
                                </div>
                            </div>

                            {source.key === 'github' && (
                                <>
                                    <input
                                        type="password"
                                        value={apiKeys.gitHubToken}
                                        onChange={(e) => setApiKeys({ ...apiKeys, gitHubToken: e.target.value })}
                                        placeholder="ghp_..."
                                        className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm font-mono mb-2`}
                                    />
                                    <p className="text-xs text-zinc-500">
                                        {t('onboarding.apiKeys.githubHint')}{' '}
                                        <a
                                            href={source.keyUrl}
                                            onClick={(e) => handleExternalLink(e, source.keyUrl!)}
                                            className="text-accent hover:underline cursor-pointer"
                                        >
                                            {t('onboarding.apiKeys.getToken')}
                                        </a>
                                    </p>
                                </>
                            )}

                            {source.key === 'artificialanalysis' && (
                                <>
                                    <input
                                        type="password"
                                        value={apiKeys.artificialAnalysisApiKey}
                                        onChange={(e) => setApiKeys({ ...apiKeys, artificialAnalysisApiKey: e.target.value })}
                                        placeholder="aa_..."
                                        className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm font-mono mb-2`}
                                    />
                                    <p className="text-xs text-zinc-500">
                                        {t('onboarding.apiKeys.aaHint')}{' '}
                                        <a
                                            href={source.keyUrl}
                                            onClick={(e) => handleExternalLink(e, source.keyUrl!)}
                                            className="text-accent hover:underline cursor-pointer"
                                        >
                                            {t('onboarding.apiKeys.getFreeKey')}
                                        </a>
                                    </p>
                                </>
                            )}
                        </div>
                    ))}
                </div>
            ) : (
                <div className={`rounded-xl border p-6 ${bgCard} text-center`}>
                    <CheckCircle size={48} className="text-green-500 mx-auto mb-3" />
                    <p className="text-sm text-zinc-500">
                        {t('onboarding.apiKeys.allReady')}
                    </p>
                </div>
            )}
        </div>
    );
}
