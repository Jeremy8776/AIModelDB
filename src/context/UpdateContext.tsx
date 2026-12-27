
import React, { createContext, useState, useEffect, useContext } from 'react';
import { isTamperedUpdate } from '../utils/electron';

interface UpdateContextType {
    updateAvailable: boolean;
    updateVersion: string;
    updateDownloaded: boolean;
    updateInfo: UpdateStatusEvent | null;
    downloadProgress: number | null;
    checkForUpdates: () => void;
    downloadUpdate: () => void;
    installUpdate: () => void;
    checking: boolean;
    /** True after a check found nothing newer. */
    upToDate: boolean;
    /** This platform cannot update itself (macOS): link to the release page instead. */
    manualDownload: boolean;
    /** Only failures the user should see. A failed background check is dropped. */
    error: string | null;
    /** Code for `error`, see electron/updates.js. */
    errorReason: string | null;
    // Dev simulation
    simulateUpdate: () => void;
}

const UpdateContext = createContext<UpdateContextType | undefined>(undefined);

export function UpdateProvider({ children }: { children: React.ReactNode }) {
    const [updateAvailable, setUpdateAvailable] = useState(false);
    const [updateVersion, setUpdateVersion] = useState('');
    const [updateDownloaded, setUpdateDownloaded] = useState(false);
    const [updateInfo, setUpdateInfo] = useState<UpdateStatusEvent | null>(null);
    const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
    const [checking, setChecking] = useState(false);
    const [upToDate, setUpToDate] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [errorReason, setErrorReason] = useState<string | null>(null);

    // The main process runs the one check at launch. This only listens.
    useEffect(() => {
        if (!window.electronAPI) return;

        return window.electronAPI.onUpdateStatus((data) => {
            switch (data.status) {
                case 'checking-for-update':
                    setChecking(true);
                    setUpToDate(false);
                    setError(null);
                    break;
                case 'update-available':
                    setChecking(false);
                    setUpdateAvailable(true);
                    setUpdateVersion(data.version ?? '');
                    setUpdateInfo(data);
                    setError(null);
                    break;
                case 'update-not-available':
                    setChecking(false);
                    setUpToDate(true);
                    setError(null);
                    break;
                case 'download-progress':
                    setDownloadProgress(data.percent ?? 0);
                    break;
                case 'update-downloaded':
                    setUpdateDownloaded(true);
                    setDownloadProgress(null);
                    setChecking(false);
                    break;
                case 'update-error':
                    setChecking(false);
                    setDownloadProgress(null);
                    if (data.background) break;
                    // An altered release is not on offer any more.
                    if (isTamperedUpdate(data.reason)) setUpdateAvailable(false);
                    // Main kept no file it would install, except when electron-updater itself failed.
                    if (data.reason !== 'update-failed') setUpdateDownloaded(false);
                    setErrorReason(data.reason ?? null);
                    setError(data.message || 'Update failed');
                    break;
            }
        });
    }, []);

    const checkForUpdates = () => {
        if (window.electronAPI) {
            setChecking(true);
            setError(null);
            window.electronAPI.checkForUpdates();
        }
    };

    const downloadUpdate = () => {
        if (window.electronAPI) {
            setError(null);
            window.electronAPI.downloadUpdate();
        }
    };

    const installUpdate = () => {
        if (window.electronAPI) {
            window.electronAPI.installUpdate();
        }
    };

    // Dev simulation function - cycles through all update states
    const simulateUpdate = () => {
        console.log('[UpdateContext] Starting update simulation...');

        // Reset state
        setUpdateAvailable(false);
        setUpdateDownloaded(false);
        setDownloadProgress(null);
        setError(null);

        // Step 1: Checking
        setChecking(true);

        setTimeout(() => {
            // Step 2: Update available
            setChecking(false);
            setUpdateAvailable(true);
            setUpdateVersion('99.0.0-demo');

            setTimeout(() => {
                // Step 3: Downloading with progress
                let progress = 0;
                const progressInterval = setInterval(() => {
                    progress += Math.random() * 15 + 5;
                    if (progress >= 100) {
                        progress = 100;
                        clearInterval(progressInterval);
                        setDownloadProgress(null);

                        // Step 4: Downloaded
                        setUpdateDownloaded(true);
                        console.log('[UpdateContext] Simulation complete - update ready to install');
                    } else {
                        setDownloadProgress(progress);
                    }
                }, 500);
            }, 2000);
        }, 1500);
    };

    return (
        <UpdateContext.Provider value={{
            updateAvailable,
            updateVersion,
            updateDownloaded,
            updateInfo,
            downloadProgress,
            checkForUpdates,
            downloadUpdate,
            installUpdate,
            checking,
            upToDate,
            manualDownload: updateInfo?.manualDownload === true,
            error,
            errorReason,
            simulateUpdate,
        }}>
            {children}
        </UpdateContext.Provider>
    );
}

export const useUpdate = (): UpdateContextType => {
    const context = useContext(UpdateContext);
    if (!context) {
        // Return dummy context if not wrapper (e.g. dev without provider)
        // or just throw
        // For fail-safety in non-electron environments:
        return {
            updateAvailable: false,
            updateVersion: '',
            updateDownloaded: false,
            updateInfo: null,
            downloadProgress: null,
            checkForUpdates: () => { },
            downloadUpdate: () => { },
            installUpdate: () => { },
            checking: false,
            upToDate: false,
            manualDownload: false,
            error: null,
            errorReason: null,
            simulateUpdate: () => { console.log('[UpdateContext] Simulate not available - no context provider'); },
        };
    }
    return context;
};
