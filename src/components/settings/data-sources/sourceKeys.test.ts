import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL_SOURCES } from '../../../services/sources/entitySources';
import { enabledBenchmarkSources } from '../../../services/sync/BenchmarkService';
import { createModelSources } from '../../../services/sync/modelSources';
import { defaultSettings } from '../../../context/settingsDefaults';
import { API_PROVIDERS } from '../../../constants/apiProviders';
import { PROVIDER_PRESETS } from '../api-config/providerPresets';
import { isMissingKey, ownKeyForSource, PROVIDER_KEY_SOURCES } from './sourceKeys';

const fetchers = createModelSources();
const enabledWith = (sourceKey: string, apiConfig: Record<string, { enabled: boolean; apiKey: string }>) =>
  fetchers.filter(f => f.isEnabled({ dataSources: { [sourceKey]: true }, apiConfig })).length
  + enabledBenchmarkSources({ dataSources: { [sourceKey]: true } }).length;

describe('isMissingKey', () => {
  it.each(Object.keys(DEFAULT_MODEL_SOURCES).filter(key => key !== 'artificialanalysis'))('agrees with the fetcher of %s', sourceKey => {
    expect(isMissingKey('models', sourceKey, defaultSettings)).toBe(enabledWith(sourceKey, {}) === 0);
    const provider = PROVIDER_KEY_SOURCES[sourceKey];
    if (provider) expect(enabledWith(sourceKey, { [provider]: { enabled: false, apiKey: 'k' } })).toBe(1);
  });

  it('covers the sources with a key of their own', () => {
    expect(isMissingKey('models', 'artificialanalysis', defaultSettings)).toBe(true);
    expect(isMissingKey('models', 'artificialanalysis', { ...defaultSettings, artificialAnalysisApiKey: 'k' })).toBe(false);
    expect(isMissingKey('models', 'replicate', { ...defaultSettings, replicateApiKey: 'k' })).toBe(false);
    expect(isMissingKey('mcp', 'glama', defaultSettings)).toBe(true);
    expect(isMissingKey('mcp', 'github', defaultSettings)).toBe(false);
    expect(ownKeyForSource('mcp', 'github')).toMatchObject({ field: 'gitHubToken', required: false });
    expect(ownKeyForSource('skills', 'github-skills')).toMatchObject({ field: 'gitHubToken', required: false });
  });

  it('sends the user to a card or a filled-in form for every provider', () => {
    const places = [...API_PROVIDERS, ...PROVIDER_PRESETS].map(p => p.key);
    expect(places).toEqual(expect.arrayContaining(Object.values(PROVIDER_KEY_SOURCES)));
  });
});
