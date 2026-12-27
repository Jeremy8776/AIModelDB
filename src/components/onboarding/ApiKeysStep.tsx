/**
 * Onboarding step 3: the keys of the selected sources that have their own (a GitHub token,
 * an Artificial Analysis key). Shows an "all ready" card when neither is selected.
 */
import { useTranslation } from 'react-i18next';
import { Key, CheckCircle } from 'lucide-react';
import { handleExternalLink } from '../../utils/external-links';
import type { DisplayEntitySource } from '../../services/sources/entitySources';
import type { WizardChoices } from './onboardingLogic';
import { BG_CARD as bgCard, BG_INPUT as bgInput } from './styles';

interface ApiKeysStepProps {
    selectedSources: DisplayEntitySource[];
    choices: WizardChoices;
    onChange: (change: Partial<WizardChoices>) => void;
}

export function ApiKeysStep({ selectedSources, choices, onChange }: ApiKeysStepProps) {
    const { t } = useTranslation();

    const fields = [
        {
            sourceKey: 'github',
            field: 'gitHubToken' as const,
            placeholder: 'ghp_...',
            hint: t('onboarding.apiKeys.githubHint'),
            link: t('onboarding.apiKeys.getToken'),
            url: 'https://github.com/settings/tokens',
        },
        {
            sourceKey: 'artificialanalysis',
            field: 'artificialAnalysisApiKey' as const,
            placeholder: 'aa_...',
            hint: t('onboarding.apiKeys.aaRequired', { defaultValue: 'Required. Without a key, a sync skips this source.' }),
            link: t('onboarding.apiKeys.getFreeKey'),
            url: 'https://artificialanalysis.ai/api-reference',
        },
    ].flatMap(entry => {
        const source = selectedSources.find(s => s.key === entry.sourceKey);
        return source ? [{ ...entry, source }] : [];
    });

    return (
        <div className="space-y-4">
            <div>
                <h3 className="text-lg font-semibold mb-2">{t('onboarding.steps.apiKeys')}</h3>
                <p className="text-sm text-text-secondary mb-4">
                    {fields.length > 0
                        ? t('onboarding.apiKeys.intro', { defaultValue: 'GitHub works without a token, but a token raises its limits. Artificial Analysis needs a free key.' })
                        : t('onboarding.apiKeys.noneNeeded')}
                </p>
            </div>

            {fields.map(({ source, field, placeholder, hint, link, url }) => (
                <div key={field} className={`rounded-xl border p-4 ${bgCard}`}>
                    <div className="flex items-start gap-3 mb-3">
                        <Key size={20} className="text-accent mt-0.5" />
                        <div className="flex-1">
                            <h4 className="font-medium">{source.label}</h4>
                            <p className="text-sm text-text-secondary mt-1">{source.description}</p>
                        </div>
                    </div>
                    <input
                        type="password"
                        autoComplete="off"
                        value={choices[field]}
                        onChange={(e) => onChange({ [field]: e.target.value })}
                        placeholder={placeholder}
                        aria-label={t('settings.apiConfig.fields.enterApiKey', { name: source.label })}
                        className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm font-mono mb-2`}
                    />
                    <p className="text-xs text-text-subtle">
                        {hint}{' '}
                        <a href={url} onClick={(e) => handleExternalLink(e, url)} className="text-accent hover:underline cursor-pointer">
                            {link}
                        </a>
                    </p>
                </div>
            ))}

            {fields.length === 0 && (
                <div className={`rounded-xl border p-6 ${bgCard} text-center`}>
                    <CheckCircle size={48} className="text-green-500 mx-auto mb-3" />
                    <p className="text-sm text-text-secondary">
                        {t('onboarding.apiKeys.allReady')}
                    </p>
                </div>
            )}
        </div>
    );
}
