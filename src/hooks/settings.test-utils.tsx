/** Settings for hook tests: kept in memory, saved asynchronously like the real provider. Only test files import it. */
import { ReactNode, useRef, useState } from 'react';
import SettingsContext, { LATEST_CONFIG_VERSION, Settings } from '../context/SettingsContext';

export function settingsWrapper(initial: Partial<Settings> = {}) {
    const live = { current: initial as Settings };
    function Wrapper({ children }: { children: ReactNode }) {
        const [settings, setSettings] = useState(live.current);
        const saveSettings = useRef(async (changes: Partial<Settings>) => {
            await Promise.resolve();
            live.current = { ...live.current, ...changes };
            setSettings(live.current);
        });
        return (
            <SettingsContext.Provider value={{ settings, saveSettings: saveSettings.current, resetSettings: () => { }, LATEST_CONFIG_VERSION }}>
                {children}
            </SettingsContext.Provider>
        );
    }
    return { Wrapper, live };
}
