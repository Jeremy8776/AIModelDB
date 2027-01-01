/**
 * The settings of the app, for every component. The shape and defaults are in
 * settingsDefaults, storage and merging in settingsStorage.
 *
 * Invariants:
 *  - Every change is applied to the settings as they are at that moment, not to the copy a
 *    component rendered with. Code that waits for a network reply passes a function.
 *  - Nothing is saved before the stored settings are loaded and decrypted.
 *  - A saved key that could not be opened stays saved, until the user enters or removes one.
 *  - Only the newest state is written, so a slow save cannot bring back an older one.
 */
import React, { createContext, useState, ReactNode, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { defaultSettings, LATEST_CONFIG_VERSION, type Settings } from './settingsDefaults';
import {
  blankSecrets, decryptSecrets, dropsSecret, encryptSecrets, keepLocked, lockedSecrets, mergeSettings, parseStoredSettings,
  removeOldCopies, SETTINGS_KEY, withoutApiProvider, withoutSecretsIn, type SettingsUpdate,
} from './settingsStorage';

export { LATEST_CONFIG_VERSION };
export type { Settings, SettingsUpdate };

export interface SettingsContextType {
  settings: Settings;
  /** Changes some settings. Resolves to false when they could not be written to disk. */
  saveSettings: (update: SettingsUpdate) => Promise<boolean>;
  /** Forgets a custom AI provider and its key. saveSettings merges, so it cannot remove one. */
  removeApiProvider: (key: string) => Promise<boolean>;
  resetSettings: () => void;
  // Current latest version constant
  LATEST_CONFIG_VERSION: number;
}

const SettingsContext = createContext<SettingsContextType>({
  settings: defaultSettings,
  saveSettings: async () => false,
  removeApiProvider: async () => false,
  resetSettings: () => { },
  LATEST_CONFIG_VERSION
});

export const SettingsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const settingsRef = useRef(defaultSettings);
  const saveVersionRef = useRef(0);
  const lockedRef = useRef<Map<string, string>>(new Map());
  const loadPromiseRef = useRef<Promise<void>>(Promise.resolve());

  // Load settings from localStorage on initial mount
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const stored = localStorage.getItem(SETTINGS_KEY);
        if (!stored) return;
        const encrypted = parseStoredSettings(stored);
        // Language and toggles do not have to wait for the keystore, and must survive its failure.
        settingsRef.current = await blankSecrets(encrypted);
        setSettings(settingsRef.current);
        lockedRef.current = lockedSecrets(encrypted, settingsRef.current);
        settingsRef.current = await decryptSecrets(encrypted);
        lockedRef.current = lockedSecrets(encrypted, settingsRef.current);
        setSettings(settingsRef.current);
      } catch (error) {
        console.error('Error loading settings from localStorage:', error);
      }
    };

    loadPromiseRef.current = loadSettings();
  }, []);

  // Sync i18n language when language setting changes
  useEffect(() => {
    const updateLanguage = async () => {
      if (settings.language) {
        // Import dynamically to avoid circular dependency
        const { translateToLanguage } = await import('../i18n');
        await translateToLanguage(settings.language);
      }
    };
    updateLanguage();
  }, [settings.language]);

  const commit = useCallback(async (change: (current: Settings) => Settings): Promise<boolean> => {
    // A save during startup would otherwise encrypt still-encrypted keys, or overwrite them with defaults.
    await loadPromiseRef.current;

    const previous = settingsRef.current;
    const next = change(previous);
    settingsRef.current = next;
    lockedRef.current = withoutSecretsIn(next, lockedRef.current);
    setSettings(next);
    const saveVersion = ++saveVersionRef.current;

    try {
      if (dropsSecret(previous, next)) removeOldCopies();
      const encrypted = keepLocked(await encryptSecrets(next), lockedRef.current);
      // A newer change holds this one too, and writes it.
      if (saveVersion !== saveVersionRef.current) return true;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(encrypted));
      return true;
    } catch (error) {
      console.error('Error saving settings to localStorage:', error);
      return false;
    }
  }, []);

  const saveSettings = useCallback((update: SettingsUpdate) => commit(
    current => mergeSettings(current, typeof update === 'function' ? update(current) : update)
  ), [commit]);

  const removeApiProvider = useCallback((key: string) => commit(current => {
    lockedRef.current = new Map([...lockedRef.current].filter(([place]) => !place.startsWith('[') || JSON.parse(place)[0] !== key));
    return withoutApiProvider(current, key);
  }), [commit]);

  const resetSettings = useCallback(() => {
    saveVersionRef.current++; // a save still being encrypted must not write the old settings back
    lockedRef.current = new Map();
    localStorage.removeItem(SETTINGS_KEY);
    settingsRef.current = defaultSettings;
    setSettings(defaultSettings);
  }, []);

  const value = useMemo(
    () => ({ settings, saveSettings, removeApiProvider, resetSettings, LATEST_CONFIG_VERSION }),
    [settings, saveSettings, removeApiProvider, resetSettings]
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => useContext(SettingsContext);

export default SettingsContext;
