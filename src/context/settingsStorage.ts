/**
 * Reading, changing and storing the settings object. No React here.
 *
 * Secrets (provider keys, tokens, custom header values) are plain text in memory and encrypted in localStorage
 * (utils/secretStorage). Nothing in this file may log a settings object.
 */
import type { ApiDir, ProviderCfg } from '../types';
import { protectSecret, revealSecret } from '../utils/secretStorage';
import { defaultSettings, type Settings } from './settingsDefaults';

export const SETTINGS_KEY = 'aiModelDB_settings';

/** Copies written by old versions. They can still hold a key in plain text, and nothing reads them any more. */
const OLD_COPIES = ['aiModelDB_apiConfig', 'aiModelDBPro_apiConfig', 'aiModelDBPro_settings'];

const SECRET_FIELDS = ['artificialAnalysisApiKey', 'gitHubToken', 'glamaApiKey', 'replicateApiKey', 'bedrockApiKey'] as const;

/** Fields to change, or a function that works them out from the settings as they are at that moment. */
export type SettingsUpdate = Partial<Settings> | ((current: Settings) => Partial<Settings>);

/** Merges a change. Providers and sources that the change does not name stay as they are. */
export function mergeSettings(base: Settings, updates: Partial<Settings>): Settings {
  return {
    ...base,
    ...updates,
    dataSources: { ...base.dataSources, ...updates.dataSources },
    mcpSources: { ...base.mcpSources, ...updates.mcpSources },
    skillSources: { ...base.skillSources, ...updates.skillSources },
    autoRefresh: { ...base.autoRefresh, ...updates.autoRefresh },
    apiConfig: { ...base.apiConfig, ...updates.apiConfig },
  };
}

/** Saved settings, of any age, completed with the defaults. Secrets are still encrypted. */
export function parseStoredSettings(json: string): Settings {
  const stored: unknown = JSON.parse(json);
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return defaultSettings;
  const settings = mergeSettings(defaultSettings, stored as Partial<Settings>);
  // Civitai starts off for new users since 0.12. Settings from before it had a switch meant "on".
  if ((stored as Partial<Settings>).dataSources?.civitai === undefined) settings.dataSources.civitai = true;
  // The same for the translation, which had no switch before 0.12 and always ran.
  if ((stored as Partial<Settings>).translateWithGoogle === undefined) settings.translateWithGoogle = true;
  // Replaced by aiDiscoveryEnabled, which costs money and so starts off whatever this one said.
  delete settings.dataSources.apiDiscovery;
  return settings;
}

/** An update for one provider. A provider removed in the meantime is not brought back. */
export function patchApiProvider(key: string, patch: Partial<ProviderCfg>) {
  return ({ apiConfig }: Settings): Partial<Settings> => {
    const current = apiConfig?.[key];
    return current ? { apiConfig: { [key]: { ...current, ...patch } } } : {};
  };
}

/** Settings without this provider and its key. A built-in provider goes back to its defaults. */
export function withoutApiProvider(settings: Settings, key: string): Settings {
  const apiConfig = { ...settings.apiConfig };
  delete apiConfig[key];
  const builtIn = defaultSettings.apiConfig[key];
  if (builtIn) apiConfig[key] = builtIn;
  return {
    ...settings,
    apiConfig,
    preferredModelProvider: settings.preferredModelProvider === key ? null : settings.preferredModelProvider,
  };
}

type Change = (secret: string) => string | Promise<string>;

/**
 * Marks a header value that went through protectSecret. Older versions saved the values as they
 * were, and a long hex value looks like encrypted text, so without the mark it would be lost.
 */
const SEALED = 'sealed:';
const sealHeader: Change = async value => SEALED + await protectSecret(value);
const openHeader: Change = value => value.startsWith(SEALED) ? revealSecret(value.slice(SEALED.length)) : value;

async function mapHeaders(headers: Record<string, string>, change: Change): Promise<Record<string, string>> {
  const next: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value === 'string') next[name] = await change(value);
  }
  return next;
}

async function mapSecrets(settings: Settings, change: Change, changeHeader: Change): Promise<Settings> {
  const next = { ...settings };
  const apiConfig: ApiDir = {};
  for (const [key, config] of Object.entries(settings.apiConfig)) {
    apiConfig[key] = config?.apiKey ? { ...config, apiKey: await change(config.apiKey) } : config;
    if (config?.headers) apiConfig[key] = { ...apiConfig[key], headers: await mapHeaders(config.headers, changeHeader) };
  }
  next.apiConfig = apiConfig;
  for (const field of SECRET_FIELDS) {
    if (settings[field]) next[field] = await change(settings[field]);
  }
  return next;
}

/** Every secret that has a value, by place. A key and a header of the same provider differ in place. */
function secretsByPlace(settings: Settings): Map<string, string> {
  const found = new Map<string, string>();
  for (const field of SECRET_FIELDS) if (settings[field]) found.set(field, settings[field]);
  for (const [key, config] of Object.entries(settings.apiConfig)) {
    if (config?.apiKey) found.set(JSON.stringify([key]), config.apiKey);
    for (const [name, value] of Object.entries(config?.headers ?? {})) if (value) found.set(JSON.stringify([key, name]), value);
  }
  return found;
}

/**
 * Stored secrets that could not be opened, for example while the system key store is locked. The
 * app shows them as empty, so a save would remove them for good without this copy.
 */
export const lockedSecrets = (stored: Settings, opened: Settings) => withoutSecretsIn(opened, secretsByPlace(stored));

/** The locked secrets that `settings` has no value for. One that the user replaced is not kept. */
export function withoutSecretsIn(settings: Settings, locked: Map<string, string>): Map<string, string> {
  if (locked.size === 0) return locked;
  const readable = secretsByPlace(settings);
  return new Map([...locked].filter(([place]) => !readable.has(place)));
}

/** `encrypted`, with each locked secret put back unless the user has entered a new one or removed its place. */
export function keepLocked(encrypted: Settings, locked: ReadonlyMap<string, string>): Settings {
  if (locked.size === 0) return encrypted;
  const next = { ...encrypted, apiConfig: { ...encrypted.apiConfig } };
  for (const field of SECRET_FIELDS) next[field] ||= locked.get(field) ?? next[field];
  for (const [key, config] of Object.entries(next.apiConfig)) {
    if (!config) continue;
    const headers = Object.entries(config.headers ?? {}).map(([name, value]) => [name, (value !== SEALED && value) || locked.get(JSON.stringify([key, name])) || value]);
    next.apiConfig[key] = {
      ...config,
      ...(config.apiKey ? {} : { apiKey: locked.get(JSON.stringify([key])) ?? config.apiKey }),
      ...(config.headers ? { headers: Object.fromEntries(headers) } : {}),
    };
  }
  return next;
}

export const encryptSecrets = (settings: Settings) => mapSecrets(settings, protectSecret, sealHeader);
export const decryptSecrets = (settings: Settings) => mapSecrets(settings, revealSecret, openHeader);
/** For the moment before decryption is done: encrypted text must never be used as a key. */
export const blankSecrets = (settings: Settings) => mapSecrets(settings, () => '', () => '');

/** True when `next` lacks a secret that `previous` had. */
export function dropsSecret(previous: Settings, next: Settings): boolean {
  return SECRET_FIELDS.some(field => previous[field] && !next[field])
    || Object.entries(previous.apiConfig).some(([key, config]) => {
      const left = next.apiConfig[key];
      return (config?.apiKey && !left?.apiKey) || Object.keys(config?.headers ?? {}).some(name => !left?.headers?.[name]);
    });
}

export function removeOldCopies(): void {
  OLD_COPIES.forEach(key => localStorage.removeItem(key));
}
