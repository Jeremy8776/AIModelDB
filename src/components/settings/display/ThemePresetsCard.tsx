/** Choosing a style preset, managing the user's own ones, and adding one from a CSS file. */
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Check, Download, Edit2, Save, Trash2, Upload, X } from 'lucide-react';
import { useTheme, type ThemePreset } from '../../../context/ThemeContext';
import { SYSTEM_PRESETS, TEMPLATE_CSS } from '../../../data/themePresets';
import { ThemedSelect } from '../../ThemedSelect';

/** True when the CSS uses the colours that the colour pickers set. */
const usesThemeColors = (css: string) => /var\(--(accent|bg|text|border)/.test(css);

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE_CSS], { type: 'text/css' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'theme-template.css';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function ThemePresetsCard({ activePreset }: { activePreset: ThemePreset }) {
  const { t } = useTranslation();
  const { customColors, savedPresets, addPreset, deletePreset, updatePreset, applyPreset } = useTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [renameValue, setRenameValue] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'warning'; message: string } | null>(null);
  const presets = [...SYSTEM_PRESETS, ...savedPresets];
  const systemNames: Record<string, string> = {
    none: t('settings.display.presets.default'),
    light: t('settings.display.presets.light', { defaultValue: 'Light' }),
    system: t('settings.display.presets.system', { defaultValue: 'Light or dark, same as the system' }),
    sketch: t('settings.display.presets.sketch'),
    retro: t('settings.display.presets.retro'),
  };

  const choose = (id: string) => {
    const preset = presets.find(p => p.id === id);
    setRenameValue(null);
    if (preset) applyPreset(preset);
  };

  const uploadCss = async (file: File) => {
    const failed = () => setFeedback({ type: 'warning', message: t('settings.display.upload.unreadable', { defaultValue: 'This file could not be read, or it is empty.' }) });
    try {
      const css = await file.text();
      if (!css.trim()) {
        failed();
        return;
      }
      const preset: ThemePreset = {
        id: `custom-${Date.now()}`,
        name: file.name.replace(/\.css$/i, '') || t('settings.display.upload.defaultName', { defaultValue: 'My style' }),
        css,
        colors: customColors,
        isSystem: false,
      };
      const stored = addPreset(preset);
      applyPreset(preset);
      if (!stored) {
        setFeedback({ type: 'warning', message: t('settings.display.upload.notSaved', { defaultValue: 'The style is in use, but it could not be saved to disk. It is gone when you close the app.' }) });
      } else if (!usesThemeColors(css)) {
        setFeedback({ type: 'warning', message: t('settings.display.upload.fixedColors', { defaultValue: 'The style is saved and in use. It does not use the colours above, so the colour pickers may not change it. The template shows how to use them.' }) });
      } else {
        setFeedback({ type: 'success', message: t('settings.display.upload.done', { defaultValue: 'The style is saved and in use. You can change its colours above.' }) });
      }
    } catch {
      failed();
    }
  };

  const saveName = () => {
    if (renameValue?.trim()) updatePreset(activePreset.id, { name: renameValue.trim() });
    setRenameValue(null);
  };

  const removeActive = () => {
    deletePreset(activePreset.id);
    applyPreset(SYSTEM_PRESETS[0]);
  };

  return (
    <div className="rounded-xl border p-4 border-border bg-bg-card">
      <div className="flex items-center justify-between mb-4">
        <h4 className="font-medium">{t('settings.display.interfaceStyle')}</h4>
        {!activePreset.isSystem && (
          <div className="flex items-center gap-2">
            {renameValue !== null ? (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  aria-label={t('settings.display.renamePreset', { defaultValue: 'Rename the preset' })}
                  className="bg-bg-input border border-border px-2 py-1 rounded text-xs"
                  autoFocus
                  onKeyDown={(e) => e.key === 'Enter' && saveName()}
                />
                <button type="button" onClick={saveName} aria-label={t('common.save')} className="p-1 hover:text-green-400"><Save size={14} /></button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setRenameValue(activePreset.name)}
                className="p-1 text-text-subtle hover:text-text"
                title={t('settings.display.renamePreset', { defaultValue: 'Rename the preset' })}
              >
                <Edit2 size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={removeActive}
              className="p-1 text-text-subtle hover:text-red-500"
              title={t('settings.display.deletePreset', { defaultValue: 'Delete the preset' })}
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div>
          <div className="block text-sm font-medium mb-2">{t('settings.display.stylePreset')}</div>
          <ThemedSelect
            value={activePreset.id}
            onChange={choose}
            options={presets.map(p => ({
              value: p.id,
              label: p.isSystem
                ? systemNames[p.id]
                : p.name + t('settings.display.customSuffix')
            }))}
            ariaLabel={t('settings.display.stylePreset')}
          />
          <p className="text-xs text-text-subtle mt-2">
            {t('settings.display.stylePresetHint')}
          </p>
        </div>

        <div className="pt-2 border-t border-border/50">
          <div className="flex items-center justify-between">
            <div>
              <h5 className="text-sm font-medium mb-1">{t('settings.display.uploadNewStyle')}</h5>
              <p className="text-xs text-text-subtle">{t('settings.display.uploadNewStyleHint')}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={downloadTemplate}
                className="text-xs flex items-center gap-2 text-text-secondary hover:text-text px-3 py-2 rounded-lg transition-all hover:bg-bg-input"
              >
                <Download size={14} />
                {t('settings.display.template')}
              </button>
              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept=".css"
                aria-label={t('settings.display.uploadCSS')}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadCss(file);
                  e.target.value = ''; // the same file can be chosen again
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs flex items-center gap-2 bg-bg-input hover:bg-accent/10 border border-border px-3 py-2 rounded-lg transition-all"
              >
                <Upload size={14} />
                {t('settings.display.uploadCSS')}
              </button>
            </div>
          </div>

          {feedback && (
            <div role="status" className={`mt-3 p-3 rounded-lg text-sm flex items-start gap-2 ${feedback.type === 'success'
              ? 'bg-green-900/30 border border-green-700/50 text-green-300'
              : 'bg-amber-900/30 border border-amber-700/50 text-amber-300'
              }`}>
              {feedback.type === 'warning' ? <AlertTriangle size={16} className="shrink-0 mt-0.5" /> : <Check size={16} className="shrink-0 mt-0.5" />}
              <span>{feedback.message}</span>
              <button type="button" onClick={() => setFeedback(null)} aria-label={t('common.dismiss')} className="ms-auto opacity-60 hover:opacity-100">
                <X size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
