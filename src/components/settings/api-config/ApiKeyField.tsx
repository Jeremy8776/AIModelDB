/**
 * The API key of one provider. A typed key is a draft until it is saved: Save checks it first,
 * a failed check keeps the draft, and "Save without checking" stores it as it is (some
 * providers have no model list to check against).
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';
import type { ApiProviderInfo } from './providers';
import type { ProviderModels } from './useProviderModels';
import { BG_INPUT } from './styles';

interface ApiKeyFieldProps {
  provider: ApiProviderInfo;
  storedKey: string;
  optional: boolean;
  models: ProviderModels;
  autoFocus: boolean;
}

export function ApiKeyField({ provider, storedKey, optional, models, autoFocus }: ApiKeyFieldProps) {
  const { t } = useTranslation();
  const [showKey, setShowKey] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const draft = models.keyDrafts[provider.key];
  const checking = models.fetchingModels[provider.key];
  const checkFailed = !!models.fetchError[provider.key];
  const id = `api-key-${provider.key}`;

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium mb-2">
        {t('settings.apiConfig.fields.apiKey')}
        {optional && <span className="text-text-subtle font-normal ml-2">{t('settings.apiConfig.fields.optionalForOllama')}</span>}
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            ref={inputRef}
            id={id}
            type={showKey ? 'text' : 'password'}
            autoComplete="off"
            value={draft ?? storedKey}
            onChange={e => models.editKey(provider.key, e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void models.saveKey(provider.key); }}
            placeholder={t('settings.apiConfig.fields.enterApiKey', { name: provider.name })}
            className={`w-full rounded-lg border ${BG_INPUT} px-3 py-2 pr-10 text-sm ${draft !== undefined ? 'border-accent ring-1 ring-accent' : ''}`}
          />
          <button
            type="button"
            onClick={() => setShowKey(shown => !shown)}
            aria-pressed={showKey}
            aria-label={t('settings.apiConfig.fields.showKey', { defaultValue: 'Show the API key' })}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-text-subtle hover:text-text transition-colors p-1"
          >
            {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        {draft !== undefined && (
          <button
            type="button"
            onClick={() => models.saveKey(provider.key)}
            disabled={checking}
            className="px-3 text-xs bg-accent hover:bg-accent-dark text-white rounded-lg disabled:opacity-50"
          >
            {checking ? t('settings.apiConfig.fields.verifying')
              : draft.trim() ? t('settings.apiConfig.fields.save')
                : t('settings.apiConfig.fields.removeKey', { defaultValue: 'Remove key' })}
          </button>
        )}
        {draft === undefined && storedKey && (
          <button type="button" onClick={() => models.removeKey(provider.key)} className="px-3 text-xs text-red-500 hover:text-red-400">
            {t('settings.apiConfig.fields.removeKey', { defaultValue: 'Remove key' })}
          </button>
        )}
      </div>
      {draft?.trim() && checkFailed && (
        <p className="mt-1 text-xs text-text-secondary">
          {t('settings.apiConfig.fields.keyNotSaved', { defaultValue: 'The check failed, so the key is not saved yet.' })}{' '}
          <button type="button" onClick={() => models.saveKeyUnchecked(provider.key)} className="underline text-accent">
            {t('settings.apiConfig.fields.saveUnchecked', { defaultValue: 'Save without checking' })}
          </button>
        </p>
      )}
    </div>
  );
}
