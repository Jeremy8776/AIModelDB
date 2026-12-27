/** The key of a source that has its own (Artificial Analysis, Glama, Replicate, AWS Bedrock, a GitHub token). Saving an empty field removes it. */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { useSettings } from '../../../context/SettingsContext';
import type { OwnKey } from './sourceKeys';

export function SourceKeyField({ sourceKey, ownKey }: { sourceKey: string; ownKey: OwnKey }) {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();
  const [draft, setDraft] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'saved' | 'failed'>('idle');
  const id = `source-key-${sourceKey}`;

  useEffect(() => {
    if (state !== 'saved') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  const save = async () => {
    if (draft === null) return;
    const stored = await saveSettings({ [ownKey.field]: draft.trim() });
    setState(stored ? 'saved' : 'failed');
    if (stored) setDraft(null);
  };

  return (
    <div className="mt-3 pt-3 border-t border-border">
      <label htmlFor={id} className="text-xs text-text-subtle block mb-1">
        {ownKey.required
          ? t('settings.dataSources.keyRequired', { defaultValue: 'API key (required)' })
          : t('settings.dataSources.tokenOptional', { defaultValue: 'Token (optional)' })}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="password"
          autoComplete="off"
          value={draft ?? settings[ownKey.field] ?? ''}
          onChange={e => { setDraft(e.target.value); setState('idle'); }}
          onKeyDown={e => { if (e.key === 'Enter') void save(); }}
          placeholder={ownKey.placeholder}
          className="flex-1 min-w-0 rounded border border-border bg-bg-input text-text px-2 py-1.5 text-xs font-mono"
        />
        <button
          type="button"
          onClick={save}
          disabled={draft === null && state !== 'saved'}
          className={`px-3 py-1.5 rounded text-xs font-medium text-white transition-all disabled:opacity-50 ${state === 'saved' ? 'bg-green-600' : 'bg-accent hover:bg-accent-dark'}`}
        >
          {state === 'saved' ? (
            <span className="flex items-center gap-1"><Check size={12} />{t('settings.dataSources.saved', { defaultValue: 'Saved' })}</span>
          ) : t('common.save')}
        </button>
      </div>
      {state === 'failed' && (
        <p role="alert" className="mt-1 text-xs text-red-500">
          {t('settings.saveFailed', { defaultValue: 'This could not be saved to disk. It works until you close the app.' })}
        </p>
      )}
    </div>
  );
}
