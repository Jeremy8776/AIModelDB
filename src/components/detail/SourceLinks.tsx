import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';
import { Model } from '../../types';
import { handleExternalLink } from '../../utils/external-links';
import { resolveSourceLinks } from '../../utils/sourceLinks';
import { TEXT_SUBTLE as textSubtle } from './styles';

const PILL = 'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-semibold';

/** "Links to sources": each source once, as a button to the model's page there. */
export function SourceLinks({ model }: { model: Model }) {
  const { t } = useTranslation();
  const links = resolveSourceLinks(model);
  if (links.length === 0) return null;

  return (
    <div className="rounded-xl p-4 bg-bg-card">
      <div className={`text-[10px] font-bold uppercase tracking-widest mb-3 ${textSubtle} opacity-60`}>
        {t('detailPanel.links.sources', 'Links to sources')}
      </div>
      <div className="flex flex-wrap gap-2">
        {links.map(({ label, url }) => url ? (
          <a
            key={url}
            href={url}
            onClick={(e) => handleExternalLink(e, url)}
            className={`${PILL} transition-all hover:scale-105 active:scale-95 hover:shadow-md bg-purple-600/10 text-purple-700 dark:text-purple-300 border-purple-600/20 hover:bg-purple-600/20`}
          >
            {label} <ExternalLink className="size-3" />
          </a>
        ) : (
          <span key={label} className={`${PILL} border-border bg-bg text-text-secondary`}>{label}</span>
        ))}
      </div>
    </div>
  );
}
