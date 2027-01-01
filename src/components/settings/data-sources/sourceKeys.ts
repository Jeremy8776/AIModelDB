/**
 * Which data sources need a key, and where that key is kept.
 *
 * Without its key a source is skipped in a sync, so the screens mark it "Needs a key".
 * sourceKeys.test.ts checks this list against the fetchers.
 */
import type { EntitySourceCategory } from '../../../services/sources/entitySources';
import type { Settings } from '../../../context/SettingsContext';

type KeyField = 'artificialAnalysisApiKey' | 'gitHubToken' | 'glamaApiKey' | 'replicateApiKey' | 'bedrockApiKey';

/** Model sources that use the key of an AI provider: source key -> key in settings.apiConfig. */
export const PROVIDER_KEY_SOURCES: Record<string, string> = {
  openai: 'openai',
  anthropic: 'anthropic',
  'google-gemini': 'google',
  mistral: 'mistral',
  cohere: 'cohere',
  groq: 'groq',
  together: 'together',
  fireworks: 'fireworks',
  deepinfra: 'deepinfra',
  cerebras: 'cerebras',
  xai: 'xai',
  perplexity: 'perplexity',
};

/** The provider whose key this source uses, if it uses one. */
export const providerForSource = (category: EntitySourceCategory, sourceKey: string): string | undefined =>
  category === 'models' ? PROVIDER_KEY_SOURCES[sourceKey] : undefined;

export interface OwnKey {
  field: KeyField;
  required: boolean;
  placeholder: string;
}

/** The key that belongs to the source itself and is typed on its card, if there is one. */
export function ownKeyForSource(category: EntitySourceCategory, sourceKey: string): OwnKey | undefined {
  if (category === 'models' && sourceKey === 'artificialanalysis') return { field: 'artificialAnalysisApiKey', required: true, placeholder: 'aa_...' };
  if ((category === 'mcp' && sourceKey === 'github') || (category === 'skills' && sourceKey === 'github-skills')) return { field: 'gitHubToken', required: false, placeholder: 'ghp_...' };
  if (category === 'models' && sourceKey === 'replicate') return { field: 'replicateApiKey', required: true, placeholder: 'r8_...' };
  if (category === 'models' && sourceKey === 'aws-bedrock') return { field: 'bedrockApiKey', required: true, placeholder: 'ABSK...' };
  if (category === 'mcp' && sourceKey === 'glama') return { field: 'glamaApiKey', required: true, placeholder: 'glama_...' };
  return undefined;
}

/** True when the source is skipped in a sync until the user adds a key. */
export function isMissingKey(
  category: EntitySourceCategory,
  sourceKey: string,
  settings: Pick<Settings, 'apiConfig' | KeyField>,
): boolean {
  const provider = providerForSource(category, sourceKey);
  if (provider) return !settings.apiConfig?.[provider]?.apiKey?.trim();
  const own = ownKeyForSource(category, sourceKey);
  return !!own?.required && !settings[own.field]?.trim();
}
