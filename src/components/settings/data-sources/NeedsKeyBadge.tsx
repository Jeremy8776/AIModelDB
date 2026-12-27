/** Marks a data source that a sync skips because its API key is missing. */
import { useTranslation } from 'react-i18next';
import { KeyRound } from 'lucide-react';

export function NeedsKeyBadge() {
  const { t } = useTranslation();
  return (
    <span
      title={t('settings.dataSources.needsKeyHint', { defaultValue: 'A sync skips this source until you add its API key.' })}
      className="inline-flex items-center gap-1 rounded bg-yellow-500/15 px-1.5 py-0.5 text-[10px] font-medium text-yellow-500"
    >
      <KeyRound size={10} /> {t('settings.dataSources.needsKey', { defaultValue: 'Needs a key' })}
    </span>
  );
}
