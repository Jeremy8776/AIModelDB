/** The server addresses the user allowed in the approval dialog, each with a way to take that back. */
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import type { CustomOrigins } from './useCustomOrigins';
import { BG_CARD } from './styles';

export function ApprovedAddresses({ customOrigins }: { customOrigins: CustomOrigins }) {
  const { t } = useTranslation();
  const { origins, remove } = customOrigins;
  if (origins.length === 0) return null;

  return (
    <div className={`rounded-xl border p-4 ${BG_CARD}`}>
      <h4 className="font-medium flex items-center gap-2">
        <ShieldCheck size={16} /> {t('settings.apiConfig.approval.listTitle', { defaultValue: 'Approved addresses' })}
      </h4>
      <p className="text-xs text-text-subtle mt-1 mb-3">
        {t('settings.apiConfig.approval.listDescription', { defaultValue: 'The app may send AI requests, with the API key, to these servers. Remove one to block it again.' })}
      </p>
      <ul className="space-y-2">
        {origins.map(origin => (
          <li key={origin} className="flex items-center justify-between gap-3 text-sm">
            <span className="font-mono break-all">{origin}</span>
            <button
              type="button"
              onClick={() => remove(origin)}
              aria-label={t('settings.apiConfig.approval.remove', { defaultValue: 'Remove {{address}}', address: origin })}
              className="text-red-500 hover:text-red-400 text-xs px-2 py-1 shrink-0"
            >
              {t('common.remove')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
