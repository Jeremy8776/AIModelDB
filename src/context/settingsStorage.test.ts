import { describe, expect, it } from 'vitest';
import { defaultSettings } from './settingsDefaults';
import { parseStoredSettings } from './settingsStorage';

const civitaiOf = (stored: object) => parseStoredSettings(JSON.stringify(stored)).dataSources.civitai;

describe('the Google Translate switch', () => {
  it('is off for new users, and on for settings saved before it existed', () => {
    expect(defaultSettings.translateWithGoogle).toBe(false);
    expect(parseStoredSettings('{"currency":"GBP"}').translateWithGoogle).toBe(true);
    expect(parseStoredSettings('{"translateWithGoogle":false}').translateWithGoogle).toBe(false);
  });
});

describe('the Civitai switch', () => {
  it('is off for new users', () => {
    expect(defaultSettings.dataSources.civitai).toBe(false);
  });

  it('stays on for settings saved before it had a switch', () => {
    expect(civitaiOf({ dataSources: { huggingface: true } })).toBe(true);
    expect(civitaiOf({ currency: 'GBP' })).toBe(true);
    expect(defaultSettings.dataSources.civitai).toBe(false); // the shared defaults are not changed
  });

  it('keeps what the user chose', () => {
    expect(civitaiOf({ dataSources: { civitai: false } })).toBe(false);
    expect(civitaiOf({ dataSources: { civitai: true } })).toBe(true);
  });
});
