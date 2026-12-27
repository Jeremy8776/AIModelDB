/**
 * "License, IP & Deployment" card of the model detail panel: licence terms,
 * hosting flags, hosting providers and usage restrictions.
 */
import { useTranslation } from 'react-i18next';
import { FileText, ExternalLink } from 'lucide-react';
import { commercialUseOf } from '../../services/api/utils/license-utils';
import { Model } from '../../types';
import { handleExternalLink, safeHref } from '../../utils/external-links';
import { LicenseHover } from './LicenseHover';
import { TEXT_SUBTLE as textSubtle } from './styles';

export function LicenseSection({ model }: { model: Model }) {
  const { t } = useTranslation();
  const commercial = commercialUseOf(model.license);

  return (
    <section className="mt-4 rounded-xl border border-border p-4">
      <div className="mb-2 flex items-center gap-2">
        <FileText className="size-4" />
        <strong className="text-sm">{t('detailPanel.licenseIPDeployment', 'License, IP & Deployment')}</strong>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <span className={textSubtle}>{t('detailPanel.license')}</span>
          <div>
            <LicenseHover name={model.license.name} />
          </div>
        </div>
        <div>
          <span className={textSubtle}>{t('detailPanel.type')}</span>
          <div>{model.license.type && t(`licenses.${model.license.type}`, { defaultValue: model.license.type })}</div>
        </div>
        <div>
          <span className={textSubtle}>{t('detailPanel.commercial')}</span>
          <div>{commercial === null ? t('common.unknown', { defaultValue: 'Unknown' }) : commercial ? t('detailPanel.allowed') : t('detailPanel.notAllowed')}</div>
        </div>
        <div>
          <span className={textSubtle}>{t('detailPanel.attribution')}</span>
          <div>{model.license.attribution_required ? t('detailPanel.required') : t('detailPanel.notRequired')}</div>
        </div>
        <div>
          <span className={textSubtle}>{t('detailPanel.copyleft')}</span>
          <div>{model.license.copyleft ? t('common.yes') : t('common.no')}</div>
        </div>
        <div>
          <span className={textSubtle}>{t('detailPanel.shareAlike', 'Share-alike')}</span>
          <div>{model.license.share_alike ? t('common.yes') : t('common.no')}</div>
        </div>
        <div>
          <span className={textSubtle}>{t('detailPanel.indemnity')}</span>
          <div>{model.indemnity || t('common.none')}</div>
        </div>
        {model.license.url && (
          <div>
            <span className={textSubtle}>{t('detailPanel.licenseUrl', 'License text')}</span>
            <div>
              <a
                href={safeHref(model.license.url)}
                onClick={(e) => handleExternalLink(e, model.license.url!)}
                className="inline-flex items-center gap-1 text-purple-600 dark:text-purple-300 hover:underline"
              >
                {t('detailPanel.viewLicense', 'View terms')} <ExternalLink className="size-3" />
              </a>
            </div>
          </div>
        )}
        {model.license.notes && (
          <div className="col-span-2">
            <span className={textSubtle}>{t('detailPanel.licenseNotes', 'License notes')}</span>
            <div className="text-xs mt-0.5">{model.license.notes}</div>
          </div>
        )}
        {model.data_provenance && (
          <div>
            <span className={textSubtle}>{t('detailPanel.dataProvenance', 'Data Provenance')}</span>
            <div>{model.data_provenance}</div>
          </div>
        )}
        {model.provider && (
          <div>
            <span className={textSubtle}>{t('detailPanel.author')}</span>
            <div>{model.provider}</div>
          </div>
        )}

        {/* Hosting / Deployment Flags */}
        <div className="col-span-2 mt-2 pt-2 border-t border-dashed border-border/50">
          <div className="flex gap-4 flex-wrap">
            {model.hosting.weights_available && (
              <div className="flex items-center gap-1.5" title={t('detailPanel.weightsHint', { defaultValue: 'Model weights can be downloaded' })}>
                <div className="w-2 h-2 rounded-full bg-green-500" />
                <span>{t('detailPanel.weights', 'Weights Available')}</span>
              </div>
            )}
            {model.hosting.api_available && (
              <div className="flex items-center gap-1.5" title={t('detailPanel.apiHint', { defaultValue: 'Available via API' })}>
                <div className="w-2 h-2 rounded-full bg-green-500" />
                <span>{t('detailPanel.api', 'API Available')}</span>
              </div>
            )}
            {model.hosting.on_premise_friendly && (
              <div className="flex items-center gap-1.5" title={t('detailPanel.onPremHint', { defaultValue: 'Can be run locally or on-premise' })}>
                <div className="w-2 h-2 rounded-full bg-green-500" />
                <span>{t('detailPanel.onPrem', 'On-Prem Friendly')}</span>
              </div>
            )}
          </div>
          {model.hosting.providers && model.hosting.providers.length > 0 && (
            <div className="mt-2">
              <span className={`text-xs ${textSubtle}`}>{t('detailPanel.providers', 'Hosted by')}</span>
              <div className="mt-1 flex flex-wrap gap-1">
                {model.hosting.providers.map(p => (
                  <span key={p} className="text-xs px-2 py-0.5 rounded bg-bg-input text-text-secondary">
                    {p}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Usage Restrictions */}
        {model.usage_restrictions && model.usage_restrictions.length > 0 && (
          <div className="col-span-2">
            <span className={textSubtle}>{t('detailPanel.usageRestrictions', 'Usage Restrictions')}</span>
            <div className="mt-1 flex flex-wrap gap-1">
              {model.usage_restrictions.map(r => (
                <span key={r} className={`px-1.5 py-0.5 rounded text-xs border border-red-500/30 bg-red-500/10 text-red-500`}>
                  {r}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

    </section>
  );
}
