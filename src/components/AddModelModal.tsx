/**
 * "Add model": a form for one record by hand. The form state and the record it
 * becomes live in `addModel/newModelDraft`.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlusCircle } from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useDialog } from '../hooks/useDialog';
import { Domain, LicenseInfo, Model } from '../types';
import { CheckField, Field, FIELD_CLASS, FormCard, TextField } from './addModel/FormFields';
import { draftToModel, emptyDraft, NewModelDraft, withLicenseName, withLicenseTerms } from './addModel/newModelDraft';
import { TagInput } from './TagInput';

interface AddModelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddModel: (model: Model) => void;
  domains: readonly (Domain | 'All')[];
  addConsoleLog: (msg: string) => void;
}

export function AddModelModal({ isOpen, onClose, onAddModel, domains, addConsoleLog }: AddModelModalProps) {
  const { t } = useTranslation();
  const dialogProps = useDialog(undefined, onClose);
  const [draft, setDraft] = useState(() => emptyDraft());

  // Lock body scroll when modal is open
  useBodyScrollLock(isOpen);

  if (!isOpen) return null;

  const { license, hosting } = draft;
  const patch = (changes: Partial<NewModelDraft>) => setDraft(prev => ({ ...prev, ...changes }));
  const setTerms = (terms: Partial<LicenseInfo>) => setDraft(prev => withLicenseTerms(prev, terms));
  const secondaryButton = 'rounded-xl border border-border bg-bg-input text-text';

  const handleAddModel = () => {
    const model = draftToModel(draft);
    addConsoleLog(`AddModelModal: Added model ${model.name}`);
    onAddModel(model);
    setDraft(emptyDraft());
    onClose();
  };

  return (
    <div {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-2 sm:p-4">
      <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl border p-4 border-border bg-bg text-text">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PlusCircle className="size-5" />
            <h3 className="text-base font-semibold">{t('addModel.title')}</h3>
          </div>
          <button type="button" onClick={onClose} className={`${secondaryButton} px-3 py-1 text-xs`}>{t('common.close')}</button>
        </div>

        <div className="space-y-4">
          <FormCard title={t('addModel.basicInfo')}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <TextField label={t('addModel.modelName')} required value={draft.name} onChange={name => patch({ name })} placeholder={t('addModel.modelNamePlaceholder')} />
              <TextField label={t('addModel.provider')} value={draft.provider} onChange={provider => patch({ provider })} placeholder={t('addModel.providerPlaceholder')} />
              <Field label={t('addModel.domain')} required>
                {id => (
                  <select id={id} value={draft.domain} onChange={e => patch({ domain: e.target.value as Domain })} className={FIELD_CLASS}>
                    {domains.filter(d => d !== 'All').map(domain => (
                      <option key={domain} value={domain}>{t(`domains.${domain}`, { defaultValue: domain })}</option>
                    ))}
                  </select>
                )}
              </Field>
              <TextField label={t('addModel.parameters')} value={draft.parameters} onChange={parameters => patch({ parameters })} placeholder={t('addModel.parametersPlaceholder')} />
            </div>
          </FormCard>

          <FormCard title={t('addModel.urlsAndResources')}>
            <div className="grid grid-cols-1 gap-4">
              <TextField label={t('addModel.modelUrl')} value={draft.url} onChange={url => patch({ url })} placeholder={t('addModel.modelUrlPlaceholder')} />
              <TextField label={t('addModel.repoUrl')} value={draft.repo} onChange={repo => patch({ repo })} placeholder={t('addModel.repoUrlPlaceholder')} />
            </div>
          </FormCard>

          <FormCard title={t('addModel.licenseInfo')}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <TextField label={t('addModel.licenseName')} value={license.name} onChange={name => setDraft(prev => withLicenseName(prev, name))} placeholder={t('addModel.licenseNamePlaceholder')} />
              <Field label={t('addModel.licenseType')}>
                {id => (
                  <select id={id} value={license.type} onChange={e => setTerms({ type: e.target.value as LicenseInfo['type'] })} className={FIELD_CLASS}>
                    <option value="OSI">{t('addModel.licenseTypeOSI')}</option>
                    <option value="Copyleft">{t('licenses.Copyleft')}</option>
                    <option value="Non-Commercial">{t('licenses.Non-Commercial')}</option>
                    <option value="Custom">{t('licenses.Custom')}</option>
                    <option value="Proprietary">{t('licenses.Proprietary')}</option>
                  </select>
                )}
              </Field>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <CheckField label={t('filters.commercialUse')} checked={license.commercial_use} onChange={commercial_use => setTerms({ commercial_use })} />
              <CheckField label={t('comparison.attributes.attributionRequired')} checked={license.attribution_required} onChange={attribution_required => setTerms({ attribution_required })} />
              <CheckField label={t('detailPanel.shareAlike')} checked={license.share_alike} onChange={share_alike => setTerms({ share_alike })} />
              <CheckField label={t('licenses.Copyleft')} checked={license.copyleft} onChange={copyleft => setTerms({ copyleft })} />
            </div>
          </FormCard>

          <FormCard title={t('addModel.hosting', { defaultValue: 'Hosting and availability' })}>
            <div className="grid grid-cols-1 gap-2">
              <CheckField label={t('modelDetail.weightsAvailable')} checked={hosting.weights_available} onChange={weights_available => patch({ hosting: { ...hosting, weights_available } })} />
              <CheckField label={t('modelDetail.apiAvailable')} checked={hosting.api_available} onChange={api_available => patch({ hosting: { ...hosting, api_available } })} />
              <CheckField label={t('modelDetail.onPremiseFriendly')} checked={hosting.on_premise_friendly} onChange={on_premise_friendly => patch({ hosting: { ...hosting, on_premise_friendly } })} />
            </div>
          </FormCard>

          <FormCard title={t('addModel.additionalInfo')}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <TextField label={t('addModel.updatedDate')} type="date" value={draft.updated_at} onChange={updated_at => patch({ updated_at })} />
              <TextField label={t('addModel.releaseDate')} type="date" value={draft.release_date} onChange={release_date => patch({ release_date })} />
              <TextField label={t('addModel.contextWindow')} value={draft.context_window} onChange={context_window => patch({ context_window })} placeholder={t('addModel.contextWindowPlaceholder')} />
              <TextField label={t('addModel.downloads')} type="number" min={0} value={draft.downloads ?? ''} onChange={text => patch({ downloads: text === '' ? null : Math.max(0, Number(text) || 0) })} />
              <Field label={t('addModel.tags')} className="md:col-span-2">
                {id => <TagInput id={id} value={draft.tags} onChange={tags => patch({ tags })} placeholder={t('addModel.tagsPlaceholder')} className={FIELD_CLASS} />}
              </Field>
            </div>
          </FormCard>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={`${secondaryButton} px-4 py-2 text-sm`}>{t('common.cancel')}</button>
            <button
              type="button"
              onClick={handleAddModel}
              disabled={!draft.name.trim()}
              className={`${secondaryButton} px-4 py-2 text-sm ${!draft.name.trim() ? 'opacity-50' : 'hover:bg-bg-elevated'}`}
            >
              {t('addModel.addModelButton')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
