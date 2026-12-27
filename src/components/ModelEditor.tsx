import { useDialog } from '../hooks/useDialog';
import { isUnknownLicense } from '../services/api/utils/license-utils';
import { toDateInput } from '../utils/dateInput';
import { TagInput } from './TagInput';
import React, { useState, useEffect, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { Model, Domain, DOMAINS } from '../types';
import ThemeContext from '../context/ThemeContext';

interface ModelEditorProps {
  model: Model | null;
  onSave: (updatedModel: Model) => void;
  onClose: () => void;
  isOpen: boolean;
}

/** Number and date boxes give text, and an empty one means "not known". */
function fieldValue(name: string, value: string): string | number | null {
  if (name === 'downloads') return value === '' || !Number.isFinite(Number(value)) ? null : Math.max(0, Number(value));
  if (name === 'release_date' || name === 'updated_at') return value || null;
  return value;
}

/**
 * A licence the app does not know carries a note that says so, and the note makes the
 * app ignore the terms. Once the user has set a term, the note no longer holds.
 */
function termsKnown(license?: Model['license']): { notes?: null } {
  return license && isUnknownLicense(license) && !isUnknownLicense({ name: license.name }) ? { notes: null } : {};
}

export function ModelEditor({ model, onSave, onClose, isOpen }: ModelEditorProps) {
  const { theme } = useContext(ThemeContext);
  const { t } = useTranslation();
  const dialogProps = useDialog(undefined, onClose);
  const [editedModel, setEditedModel] = useState<Model | null>(null);
  const [touchedFields, setTouchedFields] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  // Available domains for selection
  const domains: readonly Domain[] = DOMAINS;

  // Reset form when model changes
  useEffect(() => {
    if (model) {
      setEditedModel({ ...model });
      setTouchedFields(new Set());
      setError(null);
    }
  }, [model]);

  if (!isOpen || !editedModel) return null;

  // For nested field names like "license.name", protect the whole parent ("license").
  const topLevel = (name: string) => name.split('.')[0];
  const markTouched = (name: string) => {
    setTouchedFields(prev => {
      const next = new Set(prev);
      next.add(topLevel(name));
      return next;
    });
  };

  // Handle input changes
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    markTouched(name);

    // Handle nested properties with dot notation
    if (name.includes('.')) {
      const [parent, child] = name.split('.');
      setEditedModel(prev => {
        if (!prev) return prev;

        return {
          ...prev,
          [parent]: {
            ...prev[parent as keyof Model] as any,
            [child]: value
          }
        };
      });
    } else {
      setEditedModel(prev => {
        if (!prev) return prev;
        return { ...prev, [name]: fieldValue(name, value) };
      });
    }
  };

  // Handle checkbox changes. The only ones are the licence terms.
  const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, checked } = e.target;
    markTouched(name);

    if (name.includes('.')) {
      const [parent, child] = name.split('.');
      setEditedModel(prev => {
        if (!prev) return prev;

        return {
          ...prev,
          [parent]: {
            ...prev[parent as keyof Model] as any,
            ...termsKnown(prev.license),
            [child]: checked
          }
        };
      });
    } else {
      setEditedModel(prev => {
        if (!prev) return prev;
        return { ...prev, [name]: checked };
      });
    }
  };

  // Handle tags input
  const handleTagsChange = (tags: string[]) => {
    markTouched('tags');

    setEditedModel(prev => {
      if (!prev) return prev;
      return { ...prev, tags };
    });
  };

  // Handle form submission
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Basic validation
    if (!editedModel?.name || !editedModel.provider || !editedModel.domain) {
      setError(t('modelEditor.validationError'));
      return;
    }

    // Record fields the user touched, unioned with any pre-existing protections.
    const editedFields = Array.from(new Set([
      ...(editedModel.editedFields || []),
      ...touchedFields,
    ]));

    onSave({ ...editedModel, editedFields });
  };

  return (
    <div {...dialogProps} className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div
        className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl border p-4 border-border bg-bg text-text"
      >
        <div className="p-6">
          <h2 className="text-xl font-semibold mb-4">{t('modelEditor.title', { name: model?.name })}</h2>

          {error && (
            <div className="text-red-500 bg-red-500/10 p-3 rounded-md mb-4 border border-red-500/30">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Basic Information */}
              <div className="space-y-3 md:col-span-2">
                <h3 className="font-medium text-lg border-b pb-1 border-border">{t('modelEditor.sections.basic')}</h3>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('table.name')}</label>
                  <input
                    type="text"
                    name="name"
                    value={editedModel.name || ''}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('table.provider')}</label>
                  <input
                    type="text"
                    name="provider"
                    value={editedModel.provider || ''}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('table.domain')}</label>
                  <select
                    name="domain"
                    value={editedModel.domain || ''}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                  >
                    <option value="" disabled>{t('modelEditor.placeholders.selectDomain')}</option>
                    {domains.map(domain => (
                      <option key={domain} value={domain}>{t(`domains.${domain}`, { defaultValue: domain })}</option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('modelEditor.parameters')}</label>
                  <input
                    type="text"
                    name="parameters"
                    value={editedModel.parameters || ''}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                    placeholder={t('modelEditor.placeholders.params')}
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('modelEditor.contextWindow')}</label>
                  <input
                    type="text"
                    name="context_window"
                    value={editedModel.context_window || ''}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                    placeholder={t('modelEditor.placeholders.context')}
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('modelEditor.tags')}</label>
                  <TagInput
                    name="tags"
                    aria-label={t('modelEditor.tags')}
                    value={editedModel.tags ?? []}
                    onChange={handleTagsChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                    placeholder={t('modelEditor.placeholders.tags')}
                  />
                </div>
              </div>

              {/* License Information */}
              <div className="space-y-3 md:col-span-2">
                <h3 className="font-medium text-lg border-b pb-1 border-border">{t('modelEditor.sections.license')}</h3>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('modelEditor.licenseName')}</label>
                  <input
                    type="text"
                    name="license.name"
                    value={editedModel.license?.name || ''}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                    placeholder={t('modelEditor.placeholders.license')}
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('modelEditor.licenseType')}</label>
                  <select
                    name="license.type"
                    value={editedModel.license?.type || ''}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                  >
                    <option value="" disabled>{t('modelEditor.placeholders.selectType')}</option>
                    <option value="OSI">{t('modelEditor.licenseTypes.OSI')}</option>
                    <option value="Proprietary">{t('modelEditor.licenseTypes.Proprietary')}</option>
                    <option value="Copyleft">{t('modelEditor.licenseTypes.Copyleft')}</option>
                    <option value="Non-Commercial">{t('modelEditor.licenseTypes.NonCommercial')}</option>
                    <option value="Custom">{t('modelEditor.licenseTypes.Custom')}</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      id="commercial_use"
                      name="license.commercial_use"
                      checked={editedModel.license?.commercial_use || false}
                      onChange={handleCheckboxChange}
                      className="me-2 accent-accent"
                    />
                    <label htmlFor="commercial_use" className="text-sm">{t('modelEditor.commercialUse')}</label>
                  </div>

                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      id="attribution_required"
                      name="license.attribution_required"
                      checked={editedModel.license?.attribution_required || false}
                      onChange={handleCheckboxChange}
                      className="me-2 accent-accent"
                    />
                    <label htmlFor="attribution_required" className="text-sm">{t('modelEditor.attribution')}</label>
                  </div>

                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      id="share_alike"
                      name="license.share_alike"
                      checked={editedModel.license?.share_alike || false}
                      onChange={handleCheckboxChange}
                      className="me-2 accent-accent"
                    />
                    <label htmlFor="share_alike" className="text-sm">{t('modelEditor.shareAlike')}</label>
                  </div>

                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      id="copyleft"
                      name="license.copyleft"
                      checked={editedModel.license?.copyleft || false}
                      onChange={handleCheckboxChange}
                      className="me-2 accent-accent"
                    />
                    <label htmlFor="copyleft" className="text-sm">{t('modelEditor.copyleft')}</label>
                  </div>
                </div>
              </div>

              {/* URL and Date Information */}
              <div className="space-y-3 md:col-span-2">
                <h3 className="font-medium text-lg border-b pb-1 border-border">{t('modelEditor.sections.links')}</h3>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('modelEditor.modelUrl')}</label>
                  <input
                    type="text"
                    name="url"
                    value={editedModel.url || ''}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                    placeholder={t('modelEditor.placeholders.url')}
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('modelEditor.repoUrl')}</label>
                  <input
                    type="text"
                    name="repo"
                    value={editedModel.repo || ''}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                    placeholder={t('modelEditor.placeholders.repo')}
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('modelEditor.releaseDate')}</label>
                  <input
                    type="date"
                    name="release_date"
                    value={toDateInput(editedModel.release_date)}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('modelEditor.updatedAt')}</label>
                  <input
                    type="date"
                    name="updated_at"
                    value={toDateInput(editedModel.updated_at)}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-sm text-text-secondary">{t('modelEditor.downloads')}</label>
                  <input
                    type="number"
                    name="downloads"
                    min={0}
                    value={editedModel.downloads ?? ''}
                    onChange={handleChange}
                    className="w-full rounded-lg border px-2 py-1.5 text-sm border-border bg-input text-text"
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border transition-colors border-border bg-bg-card text-text-secondary hover:bg-bg-input hover:text-text"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg border-0 bg-accent text-white hover:bg-accent-dark transition-colors"
              >
                {t('modelEditor.saveChanges')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
