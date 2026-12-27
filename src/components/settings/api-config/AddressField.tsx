/**
 * The server address of one provider. What is typed is kept here until Save or Enter, because
 * saving asks the user to approve an unknown address. A saved address that is not approved
 * keeps a notice with a way to ask again.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { isServerAddress } from './addresses';
import type { CustomOrigins } from './useCustomOrigins';
import { BG_INPUT } from './styles';

interface AddressFieldProps {
  id: string;
  /** The saved address, or the provider's own. */
  value: string;
  /** Used when the field is emptied. Without it, an address is required. */
  defaultValue: string;
  customOrigins: CustomOrigins;
  onSave: (address: string) => Promise<unknown>;
  /** The address is saved and the app may connect to it. */
  onReady: (address: string) => void;
}

export function AddressField({ id, value, defaultValue, customOrigins, onSave, onReady }: AddressFieldProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const blocked = draft === null && customOrigins.isBlocked(value);

  const askApproval = async (address: string) => {
    setAsking(true);
    const answer = await customOrigins.approve(address);
    setAsking(false);
    setError(answer.error
      ? t('settings.apiConfig.approval.failed', { defaultValue: 'The address could not be approved: {{reason}}', reason: answer.error })
      : '');
    if (answer.approved) onReady(address);
  };

  const save = async () => {
    if (draft === null || asking) return;
    const address = draft.trim() || defaultValue;
    if (!isServerAddress(address)) {
      setError(t('settings.apiConfig.errors.addressInvalid', { defaultValue: 'Enter a full address that starts with https:// or http://' }));
      return;
    }
    await onSave(address);
    setDraft(null);
    await askApproval(address);
  };

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium mb-2">{t('settings.apiConfig.fields.baseUrl')}</label>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={draft ?? value}
          onChange={e => { setDraft(e.target.value === value ? null : e.target.value); setError(''); }}
          onKeyDown={e => { if (e.key === 'Enter') void save(); }}
          placeholder={defaultValue || 'https://api.example.com/v1'}
          aria-invalid={!!error}
          aria-describedby={error || blocked ? `${id}-note` : undefined}
          className={`flex-1 rounded-lg border ${BG_INPUT} px-3 py-2 text-sm`}
        />
        {draft !== null && (
          <button type="button" onClick={save} disabled={asking} className="px-3 text-xs bg-accent hover:bg-accent-dark text-white rounded-lg disabled:opacity-50">
            {t('settings.apiConfig.fields.save')}
          </button>
        )}
      </div>
      <div id={`${id}-note`} role="status">
        {error && <p className="mt-1 text-red-500 text-xs">{error}</p>}
        {blocked && (
          <div className="mt-2 flex items-center gap-2 text-xs text-yellow-500">
            <AlertCircle size={14} className="shrink-0" />
            <span className="flex-1">
              {t('settings.apiConfig.approval.blocked', { defaultValue: 'This address is not approved, so the app does not connect to it.' })}
            </span>
            <button type="button" onClick={() => askApproval(value)} disabled={asking} className="underline shrink-0 disabled:opacity-50">
              {t('settings.apiConfig.approval.askAgain', { defaultValue: 'Ask again' })}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
