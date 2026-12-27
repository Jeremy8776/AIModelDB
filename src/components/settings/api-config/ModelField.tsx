/** The model of one provider: a picker when a list is known, a text field when it is not, and Refresh. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, CheckCircle, RefreshCw } from 'lucide-react';
import type { ProviderCfg } from '../../../types';
import { resolveModel } from '../../../services/api/providers/request-builder';
import { ThemedSelect } from '../../ThemedSelect';
import type { ApiProviderInfo } from './providers';
import { BG_INPUT } from './styles';

interface ModelFieldProps {
  provider: ApiProviderInfo;
  config: ProviderCfg;
  fetching: boolean;
  error: string;
  canRefresh: boolean;
  onChange: (model: string) => void;
  onRefresh: () => void;
}

export function ModelField({ provider, config, fetching, error, canRefresh, onChange, onRefresh }: ModelFieldProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const fetched = config.cachedModels?.length ? config.cachedModels : null;
  const known = fetched ?? provider.models;
  // What requests really use. A retired model has already been replaced.
  const { model, replaced } = resolveModel(provider.key, config);
  const options = !model || known.some(m => m.value === model) ? known : [{ value: model, label: model }, ...known];
  const label = t('settings.apiConfig.fields.model');

  const saveDraft = () => {
    if (draft !== null) onChange(draft.trim());
    setDraft(null);
  };

  return (
    <div>
      <div className="block text-sm font-medium mb-2">{label}</div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          {known.length > 0 || provider.isLocal ? (
            <ThemedSelect
              value={model}
              onChange={onChange}
              options={options}
              disabled={options.length === 0}
              placeholder={options.length > 0 ? t('settings.apiConfig.fields.selectModel') : t('settings.apiConfig.fields.noModelsFetched')}
              ariaLabel={label}
            />
          ) : (
            <input
              type="text"
              value={draft ?? model}
              onChange={e => setDraft(e.target.value)}
              onBlur={saveDraft}
              onKeyDown={e => { if (e.key === 'Enter') saveDraft(); }}
              placeholder={t('settings.apiConfig.fields.enterModelName')}
              aria-label={label}
              className={`w-full rounded-lg border ${BG_INPUT} px-3 py-2 text-sm`}
            />
          )}
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={fetching || !canRefresh}
          className="px-3 rounded-lg border border-border bg-bg-input text-text-secondary hover:text-text flex items-center transition-colors disabled:opacity-50"
          title={t('settings.apiConfig.fields.fetchModelsTooltip')}
          aria-label={t('settings.apiConfig.fields.fetchModelsTooltip')}
        >
          <RefreshCw size={16} className={fetching ? 'animate-spin' : ''} />
        </button>
      </div>
      {replaced && (
        <div role="status" className="mt-2 flex items-start gap-2 text-xs text-yellow-500">
          <AlertCircle size={14} className="shrink-0" />
          <span>
            {t('settings.apiConfig.fields.modelRetired', {
              defaultValue: '{{provider}} has retired your saved model "{{model}}". The app uses {{replacement}} instead. Choose a model to confirm this or change it.',
              provider: provider.name, model: replaced, replacement: model,
            })}
          </span>
        </div>
      )}
      <div role="status">
        {error && (
          <div className="mt-1 flex items-center gap-1 text-red-500 text-xs">
            <AlertCircle size={12} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {fetched && !error && (
          <div className="mt-1 flex items-center gap-1 text-green-500 text-xs">
            <CheckCircle size={12} />
            <span>{t('settings.apiConfig.fields.fetchedModels', { count: fetched.length })}</span>
          </div>
        )}
      </div>
    </div>
  );
}
