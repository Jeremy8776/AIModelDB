/**
 * "Add custom provider" form. The key is the name in lower case with spaces
 * as underscores; a name that maps to an existing key is refused, and so are
 * custom headers that are not valid JSON (both shown in the themed alert).
 * On success the form clears.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { useSettings } from '../../../context/SettingsContext';
import { ThemedSelect } from '../../ThemedSelect';
import { showAlert } from '../../../utils/confirmation';
import { BG_CARD as bgCard, BG_INPUT as bgInput } from './styles';

export function CustomProviderForm() {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();
  const [customProviderName, setCustomProviderName] = useState('');
  const [customProviderBaseUrl, setCustomProviderBaseUrl] = useState('');
  const [customProviderProtocol, setCustomProviderProtocol] = useState<'openai' | 'anthropic' | 'google' | 'ollama'>('openai');
  const [customProviderHeaders, setCustomProviderHeaders] = useState('');

  const handleAddCustomProvider = () => {
    if (!customProviderName) return;
    const key = customProviderName.toLowerCase().replace(/\s+/g, '_');

    if (settings.apiConfig?.[key]) {
      showAlert(t('settings.apiConfig.custom.existsError'), { confirmText: t('common.ok') });
      return;
    }

    let parsedHeaders = {};
    try {
      if (customProviderHeaders) {
        parsedHeaders = JSON.parse(customProviderHeaders);
      }
    } catch (e) {
      showAlert(t('settings.apiConfig.custom.jsonError'), { confirmText: t('common.ok') });
      return;
    }

    saveSettings({
      apiConfig: {
        ...settings.apiConfig,
        [key]: {
          enabled: true,
          name: customProviderName,
          baseUrl: customProviderBaseUrl,
          isCustom: true,
          protocol: customProviderProtocol,
          headers: parsedHeaders,
          apiKey: '',
          model: '',
          cachedModels: []
        }
      }
    });
    setCustomProviderName('');
    setCustomProviderBaseUrl('');
    setCustomProviderProtocol('openai');
    setCustomProviderHeaders('');
  };

  return (
    <div className={`rounded-xl border p-4 ${bgCard} border-dashed border-zinc-700`}>
      <div className="mb-4">
        <h4 className="font-medium flex items-center gap-2 mb-1">
          <Plus size={16} /> {t('settings.apiConfig.custom.title')}
        </h4>
        <p className="text-xs text-zinc-500">
          {t('settings.apiConfig.custom.description')}
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
        <div>
          <label className="block text-sm font-medium mb-1">{t('settings.apiConfig.fields.providerName')}</label>
          <input
            type="text"
            value={customProviderName}
            onChange={(e) => setCustomProviderName(e.target.value)}
            placeholder={t('settings.apiConfig.fields.providerNamePlaceholder')}
            className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm`}
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('settings.apiConfig.fields.protocol')}</label>
          <ThemedSelect
            value={customProviderProtocol}
            onChange={(val) => setCustomProviderProtocol(val as any)}
            options={[
              { value: 'openai', label: 'Standard / OpenAI Compatible' },
              { value: 'anthropic', label: 'Anthropic Compatible' },
              { value: 'ollama', label: 'Ollama Native' },
              { value: 'google', label: 'Google Gemini' },
              { value: 'other', label: 'Other / Custom (Generic)' }
            ]}
            ariaLabel="Protocol"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-1">{t('settings.apiConfig.fields.baseUrl')}</label>
          <input
            type="text"
            value={customProviderBaseUrl}
            onChange={(e) => setCustomProviderBaseUrl(e.target.value)}
            placeholder="https://api.example.com/v1"
            className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm`}
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-1">
            {t('settings.apiConfig.fields.customHeaders')} <span className="text-zinc-500 font-normal text-xs">{t('settings.apiConfig.fields.optionalJson')}</span>
          </label>
          <textarea
            value={customProviderHeaders}
            onChange={(e) => setCustomProviderHeaders(e.target.value)}
            placeholder={t('settings.apiConfig.fields.headersPlaceholder')}
            className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm font-mono h-16`}
          />
        </div>
      </div>
      <button
        onClick={handleAddCustomProvider}
        disabled={!customProviderName}
        className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-white rounded-lg transition-colors font-medium border border-zinc-700"
      >
        {t('settings.apiConfig.custom.addProvider')}
      </button>
    </div>
  );
}
