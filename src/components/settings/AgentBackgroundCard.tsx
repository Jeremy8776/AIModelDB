/**
 * Settings > Agent Access > Background: keep the app running when its window is closed, so that
 * agents keep the database, and optionally start it hidden at sign-in.
 *
 * The main process owns both settings and the tray icon (electron/background.js).
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingToggle } from './SettingToggle';

export function AgentBackgroundCard() {
    const { t } = useTranslation();
    const api = window.electronAPI?.background;
    const [state, setState] = useState<BackgroundStatus | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = (request: Promise<BackgroundStatus | null>) => {
        setError(null);
        request.then(next => { if (next) setState(next); })
            .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
    };
    useEffect(() => { if (api) load(api.get()); }, [api]);

    if (!api) return null;
    return (
        <div className="rounded-xl border border-border bg-bg-card p-4 space-y-4">
            {error && <p className="text-sm text-red-500" role="alert">{error}</p>}
            {state && (
                <SettingToggle
                    title={t('settings.agentAccess.background.keep')}
                    description={t('settings.agentAccess.background.keepHint')}
                    checked={state.keepRunning}
                    onChange={keepRunning => load(api.set({ keepRunning }))}
                />
            )}
            {state?.keepRunning && state.canStartAtSignIn && (
                <SettingToggle
                    title={t('settings.agentAccess.background.signIn')}
                    description={t('settings.agentAccess.background.signInHint')}
                    checked={state.startAtSignIn}
                    onChange={startAtSignIn => load(api.set({ startAtSignIn }))}
                />
            )}
        </div>
    );
}
