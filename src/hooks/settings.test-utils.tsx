/** Settings for hook and component tests: kept in memory, saved asynchronously like the real provider. Only test files import it. */
import { ReactNode, useRef, useState } from 'react';
import SettingsContext, { LATEST_CONFIG_VERSION, Settings, SettingsUpdate } from '../context/SettingsContext';
import { ModalProvider } from '../context/ModalContext';
import { mergeSettings, withoutApiProvider } from '../context/settingsStorage';

export function settingsWrapper(initial: Partial<Settings> = {}) {
    const live = { current: initial as Settings };
    function Wrapper({ children }: { children: ReactNode }) {
        const [settings, setSettings] = useState(live.current);
        const commit = async (change: (current: Settings) => Settings) => {
            await Promise.resolve();
            live.current = change(live.current);
            setSettings(live.current);
            return true;
        };
        const value = useRef({
            saveSettings: (update: SettingsUpdate) => commit(
                current => mergeSettings(current, typeof update === 'function' ? update(current) : update)
            ),
            removeApiProvider: (key: string) => commit(current => withoutApiProvider(current, key)),
            resetSettings: () => { },
        });
        return (
            <SettingsContext.Provider value={{ ...value.current, settings, LATEST_CONFIG_VERSION }}>
                <ModalProvider>{children}</ModalProvider>
            </SettingsContext.Provider>
        );
    }
    return { Wrapper, live };
}
