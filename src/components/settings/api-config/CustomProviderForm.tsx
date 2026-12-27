/**
 * "Add custom provider" form. The provider is saved under the key that providerKeyFor gives
 * its name; a name that maps to a saved provider is refused. After the save the app asks the
 * user to approve an unknown address: Deny keeps the provider, and its card shows the notice.
 *
 * `preset` fills the form for a data source whose provider has no card.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { useSettings } from '../../../context/SettingsContext';
import type { ProviderCfg } from '../../../types';
import { ThemedSelect } from '../../ThemedSelect';
import { isServerAddress } from './addresses';
import { MAX_HEADERS, parseHeaders, refusedHeaders } from './customHeaders';
import { providerKeyFor, type ProviderPreset } from './providerPresets';
import type { CustomOrigins } from './useCustomOrigins';
import { BG_CARD as bgCard, BG_INPUT as bgInput } from './styles';

type Protocol = NonNullable<ProviderCfg['protocol']>;

interface CustomProviderFormProps {
  customOrigins: CustomOrigins;
  preset?: ProviderPreset;
  onAdded: (key: string) => void;
}

export function CustomProviderForm({ customOrigins, preset, onAdded }: CustomProviderFormProps) {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(preset?.name ?? '');
  const [baseUrl, setBaseUrl] = useState(preset?.baseUrl ?? '');
  const [protocol, setProtocol] = useState<Protocol>('openai');
  const [headers, setHeaders] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (preset) formRef.current?.scrollIntoView?.({ block: 'center' });
  }, [preset]);

  const refused = refusedHeaders(parseHeaders(headers) ?? {});

  const addProvider = async () => {
    const key = providerKeyFor(name);
    if (!key) return;
    if (settings.apiConfig?.[key]) {
      setError(t('settings.apiConfig.custom.existsError'));
      return;
    }
    const address = baseUrl.trim();
    // The other protocols fall back to the provider's own server.
    if (address ? !isServerAddress(address) : protocol === 'openai') {
      setError(t('settings.apiConfig.errors.addressInvalid', { defaultValue: 'Enter a full address that starts with https:// or http://' }));
      return;
    }
    const parsedHeaders = parseHeaders(headers);
    if (!parsedHeaders) {
      setError(t('settings.apiConfig.custom.jsonError'));
      return;
    }
    if (refused.length > 0) return; // the field says which ones and why

    await saveSettings({
      apiConfig: {
        [key]: {
          // A preset is here for its data source, which needs only the key. AI checks stay the user's choice.
          enabled: key !== preset?.key, name: name.trim(), baseUrl: address, isCustom: true, protocol,
          headers: parsedHeaders, apiKey: '', model: '', cachedModels: [],
        },
      },
    });
    setName('');
    setBaseUrl('');
    setProtocol('openai');
    setHeaders('');
    setError('');
    if (address) await customOrigins.approve(address);
    onAdded(key);
  };

  return (
    <form
      ref={formRef}
      onSubmit={e => { e.preventDefault(); void addProvider(); }}
      className={`rounded-xl border p-4 ${bgCard} border-dashed`}
    >
      <div className="mb-4">
        <h4 className="font-medium flex items-center gap-2 mb-1">
          <Plus size={16} /> {t('settings.apiConfig.custom.title')}
        </h4>
        <p className="text-xs text-text-subtle">
          {t('settings.apiConfig.custom.description')}
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
        <div>
          <label htmlFor={`${id}-name`} className="block text-sm font-medium mb-1">{t('settings.apiConfig.fields.providerName')}</label>
          <input
            id={`${id}-name`}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('settings.apiConfig.fields.providerNamePlaceholder')}
            className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm`}
          />
        </div>
        <div>
          <div className="block text-sm font-medium mb-1">{t('settings.apiConfig.fields.protocol')}</div>
          <ThemedSelect
            value={protocol}
            onChange={value => setProtocol(value as Protocol)}
            options={[
              { value: 'openai', label: t('settings.apiConfig.protocols.openai', { defaultValue: 'OpenAI compatible (most servers)' }) },
              { value: 'anthropic', label: t('settings.apiConfig.protocols.anthropic', { defaultValue: 'Anthropic compatible' }) },
              { value: 'ollama', label: t('settings.apiConfig.protocols.ollama', { defaultValue: 'Ollama' }) },
              { value: 'google', label: t('settings.apiConfig.protocols.google', { defaultValue: 'Google Gemini' }) },
            ]}
            ariaLabel={t('settings.apiConfig.fields.protocol')}
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor={`${id}-address`} className="block text-sm font-medium mb-1">{t('settings.apiConfig.fields.baseUrl')}</label>
          <input
            id={`${id}-address`}
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://api.example.com/v1"
            className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm`}
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor={`${id}-headers`} className="block text-sm font-medium mb-1">
            {t('settings.apiConfig.fields.customHeaders')} <span className="text-text-subtle font-normal text-xs">{t('settings.apiConfig.fields.optionalJson')}</span>
          </label>
          <textarea
            id={`${id}-headers`}
            value={headers}
            onChange={(e) => setHeaders(e.target.value)}
            placeholder={t('settings.apiConfig.fields.headersPlaceholder')}
            aria-invalid={refused.length > 0}
            aria-describedby={`${id}-headers-hint ${id}-headers-refused`}
            className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm font-mono h-16`}
          />
          <p id={`${id}-headers-hint`} className="mt-1 text-xs text-text-subtle">
            {t('settings.apiConfig.fields.headersHint', { defaultValue: 'The desktop app sends these only to an address you approve. They are not sent to the built-in providers or to Ollama on this computer.' })}
          </p>
          <div id={`${id}-headers-refused`} role="status">
            {refused.length > 0 && (
              <p className="mt-1 text-xs text-red-500">
                {t('settings.apiConfig.custom.headersRefused', {
                  defaultValue: 'Remove or correct these headers, because the app does not send them: {{names}}. Headers that control the connection, such as Host or Cookie, are not allowed. A value must be one line of plain text. The limit is {{max}} headers.',
                  names: refused.join(', '), max: MAX_HEADERS,
                })}
              </p>
            )}
          </div>
        </div>
      </div>
      {error && <p role="alert" className="mb-3 text-red-500 text-xs">{error}</p>}
      <button
        type="submit"
        disabled={!name.trim()}
        className="w-full py-2 bg-bg-input hover:text-accent disabled:opacity-50 text-text rounded-lg transition-colors font-medium border border-border"
      >
        {t('settings.apiConfig.custom.addProvider')}
      </button>
    </form>
  );
}
