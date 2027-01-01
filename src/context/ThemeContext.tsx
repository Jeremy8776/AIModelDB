/**
 * Colours, light or dark mode, extra CSS and the saved style presets.
 *
 * Kept apart from the settings, each part under its own localStorage key, so the look is
 * there before the settings are decrypted. A write that fails (disk full) never breaks the
 * page: the change works until the app closes, and the preset functions answer false.
 *
 * Invariant: light or dark is worked out from the background colour. Nothing else sets it, so
 * the `dark:` styles always suit the colours that are on the screen.
 */
import React, { createContext, useState, ReactNode, useCallback, useContext, useEffect, useRef } from 'react';
import { DEFAULT_THEME } from '../data/themes/default';
import { LIGHT_THEME } from '../data/themes/light';
import { RETRO_THEME } from '../data/themes/retro';
import { SKETCH_THEME } from '../data/themes/sketch';
import { modeOf, shade, textOn, withAlpha, type ThemeType } from '../utils/themeColors';

export type { ThemeType };

// Define the structure for custom colors
export interface CustomColors {
  primary: string;
  accent: string;
  background: string;
  card: string;
  text: string;
  border: string; // Added border
}

export const DEFAULT_COLORS: CustomColors = DEFAULT_THEME.colors!;

/** Id of the preset that is light or dark with the operating system. */
export const FOLLOW_SYSTEM = 'system';
const systemQuery = () => window.matchMedia?.('(prefers-color-scheme: light)');
const systemColors = (): CustomColors => (systemQuery()?.matches ? LIGHT_THEME.colors! : DEFAULT_COLORS);

/** Not SYSTEM_PRESETS from data/themePresets: that file needs this one first. */
const BUILT_IN = [DEFAULT_THEME, LIGHT_THEME, SKETCH_THEME, RETRO_THEME];

export interface ThemePreset {
  id: string;
  name: string;
  css: string;
  colors?: CustomColors;
  isSystem?: boolean;
}

interface ThemeContextType {
  theme: ThemeType;

  customCss: string;
  setCustomCss: (css: string) => void;

  customColors: CustomColors;
  setCustomColors: (colors: CustomColors) => void;
  resetColors: () => void; // Resets to default colors (but keeps current CSS? or reset all?)

  savedPresets: ThemePreset[];
  /** The preset functions answer false when the list could not be written to disk. */
  addPreset: (preset: ThemePreset) => boolean;
  updatePreset: (id: string, updates: Partial<ThemePreset>) => boolean;
  deletePreset: (id: string) => boolean;
  activePresetId: string | null;
  /** Makes a preset the active one: its CSS and colours. Takes the preset itself, so one that was just added works too. */
  applyPreset: (preset: ThemePreset) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'dark',
  customCss: '',
  setCustomCss: () => { },
  customColors: DEFAULT_COLORS,
  setCustomColors: () => { },
  resetColors: () => { },
  savedPresets: [],
  addPreset: () => false,
  updatePreset: () => false,
  deletePreset: () => false,
  activePresetId: null,
  applyPreset: () => { }
});

const CSS_STORAGE_KEY = 'aiModelDB_customCss';
const COLORS_STORAGE_KEY = 'aiModelDB_customColors';
const PRESETS_STORAGE_KEY = 'aiModelDB_savedPresets';
const ACTIVE_PRESET_KEY = 'aiModelDB_activePresetId';

function store(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    console.error('Could not save the theme:', error);
    return false;
  }
}

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Custom CSS State
  // The stored copy of a built-in theme is as old as the day it was picked, so its own CSS goes first.
  const [customCss, setCustomCssState] = useState<string>(() => {
    const builtIn = BUILT_IN.find(preset => preset.id === localStorage.getItem(ACTIVE_PRESET_KEY));
    return builtIn?.css ?? localStorage.getItem(CSS_STORAGE_KEY) ?? '';
  });

  // Custom Colors State
  const [customColors, setCustomColorsState] = useState<CustomColors>(() => {
    try {
      if (localStorage.getItem(ACTIVE_PRESET_KEY) === FOLLOW_SYSTEM) return systemColors();
      const saved = localStorage.getItem(COLORS_STORAGE_KEY);
      return saved ? { ...DEFAULT_COLORS, ...JSON.parse(saved) } : DEFAULT_COLORS;
    } catch { return DEFAULT_COLORS; }
  });

  // Saved Presets
  const [savedPresets, setSavedPresets] = useState<ThemePreset[]>(() => {
    try {
      const saved = localStorage.getItem(PRESETS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  const [activePresetId, setActivePresetId] = useState<string | null>(() => {
    return localStorage.getItem(ACTIVE_PRESET_KEY) || null;
  });

  // A colour that is being typed is not a colour yet: then the last mode stays.
  const lastMode = useRef<ThemeType>('dark');
  const theme = modeOf(customColors.background) ?? lastMode.current;
  useEffect(() => { lastMode.current = theme; }, [theme]);

  // Apply basic theme class
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Apply Custom CSS
  useEffect(() => {
    let styleTag = document.getElementById('custom-user-css');
    if (!styleTag) {
      styleTag = document.createElement('style');
      styleTag.id = 'custom-user-css';
      document.head.appendChild(styleTag);
    }
    styleTag.textContent = customCss;
  }, [customCss]);

  // Apply Custom Colors as CSS Variables
  useEffect(() => {
    const root = document.documentElement;
    const { accent, background, card, text, border } = customColors;

    // Main Variables
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--bg', background);
    root.style.setProperty('--bgCard', card);
    root.style.setProperty('--text', text);
    // Explicit Border Variable from user selection
    root.style.setProperty('--border', border);
    root.style.setProperty('--borderInput', border); // Make inputs match generic border

    const isLight = theme === 'light';
    root.style.setProperty('--accentHover', shade(accent, 20));
    root.style.setProperty('--accentLight', shade(accent, 40));
    root.style.setProperty('--accentDark', shade(accent, -20));
    root.style.setProperty('--accentGlow', withAlpha(accent, 0.3));
    root.style.setProperty('--accentFaint', withAlpha(accent, 0.15));
    root.style.setProperty('--accentMuted', withAlpha(accent, 0.25));
    root.style.setProperty('--accentSoft', withAlpha(accent, 0.4));
    root.style.setProperty('--onAccent', textOn(accent));

    // Away from the background: lighter on a dark page, darker on a light one.
    root.style.setProperty('--bgInput', shade(background, isLight ? -8 : 10));
    root.style.setProperty('--bgElevated', shade(background, isLight ? -14 : 15));

    // The weakest text still has a contrast of 4.5:1 in the built-in light and dark colours.
    root.style.setProperty('--textSecondary', withAlpha(text, isLight ? 0.75 : 0.7));
    root.style.setProperty('--textSubtle', withAlpha(text, isLight ? 0.66 : 0.52));
    root.style.setProperty('--textMuted', withAlpha(text, isLight ? 0.66 : 0.52));

    root.style.setProperty('--borderSubtle', withAlpha(border, 0.5));
    root.style.setProperty('--borderFaint', withAlpha(border, 0.25));
  }, [customColors, theme]);

  const setCustomCss = useCallback((css: string) => {
    setCustomCssState(css);
    store(CSS_STORAGE_KEY, css);
  }, []);

  const setCustomColors = useCallback((colors: CustomColors) => {
    setCustomColorsState(colors);
    store(COLORS_STORAGE_KEY, JSON.stringify(colors));
  }, []);

  const applyPreset = useCallback((preset: ThemePreset) => {
    setActivePresetId(preset.id);
    store(ACTIVE_PRESET_KEY, preset.id);
    setCustomCss(preset.css);
    if (preset.id === FOLLOW_SYSTEM) setCustomColors(systemColors());
    else if (preset.colors) setCustomColors(preset.colors);
  }, [setCustomCss, setCustomColors]);

  // The system can change between light and dark while the app runs.
  useEffect(() => {
    if (activePresetId !== FOLLOW_SYSTEM) return;
    const query = systemQuery();
    const follow = () => setCustomColors(systemColors());
    query?.addEventListener('change', follow);
    return () => query?.removeEventListener('change', follow);
  }, [activePresetId, setCustomColors]);

  // The ref holds the newest list, so two changes in one event do not lose the first.
  const presetsRef = useRef(savedPresets);
  const changePresets = useCallback((change: (presets: ThemePreset[]) => ThemePreset[]): boolean => {
    presetsRef.current = change(presetsRef.current);
    setSavedPresets(presetsRef.current);
    return store(PRESETS_STORAGE_KEY, JSON.stringify(presetsRef.current));
  }, []);

  const addPreset = useCallback((preset: ThemePreset) => changePresets(presets => [...presets, preset]), [changePresets]);

  const updatePreset = useCallback((id: string, updates: Partial<ThemePreset>) => changePresets(
    presets => presets.map(p => p.id === id ? { ...p, ...updates } : p)
  ), [changePresets]);

  const deletePreset = useCallback((id: string) => changePresets(
    presets => presets.filter(p => p.id !== id)
  ), [changePresets]);

  const resetColors = () => setCustomColors(DEFAULT_COLORS);

  return (
    <ThemeContext.Provider value={{
      theme,
      customCss, setCustomCss,
      customColors, setCustomColors, resetColors,
      savedPresets, addPreset, updatePreset, deletePreset,
      activePresetId, applyPreset
    }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);

export default ThemeContext;
