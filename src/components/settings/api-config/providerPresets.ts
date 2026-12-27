/**
 * AI providers that work as a data source but have no card of their own. The custom provider
 * form fills itself in from this list, because a source finds its key under exactly this `key`.
 */
export interface ProviderPreset {
  key: string;
  name: string;
  baseUrl: string;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  { key: 'mistral', name: 'Mistral AI', baseUrl: 'https://api.mistral.ai/v1' },
  { key: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
  { key: 'together', name: 'Together AI', baseUrl: 'https://api.together.xyz/v1' },
  { key: 'fireworks', name: 'Fireworks AI', baseUrl: 'https://api.fireworks.ai/inference/v1' },
  { key: 'deepinfra', name: 'DeepInfra', baseUrl: 'https://api.deepinfra.com/v1/openai' },
  { key: 'cerebras', name: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1' },
  { key: 'xai', name: 'xAI', baseUrl: 'https://api.x.ai/v1' },
];

/** The key a provider name is saved under. "Together AI" and "together" are both `together`. */
export function providerKeyFor(name: string): string {
  const typed = name.trim().toLowerCase();
  const preset = PROVIDER_PRESETS.find(p => p.key === typed || p.name.toLowerCase() === typed);
  return preset?.key ?? typed.replace(/\s+/g, '_');
}
