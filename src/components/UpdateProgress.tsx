/**
 * Update Progress Component
 * 
 * Floating toast-like component that displays app update progress.
 * Shows different states: checking, available, downloading, downloaded, error.
 * Integrates with UpdateContext for real update state.
 * 
 * @module UpdateProgress
 */

import React, { useState, useEffect } from 'react';
import { Download, RefreshCw, CheckCircle, AlertCircle, ShieldAlert, ExternalLink, X, Loader2, Sparkles } from 'lucide-react';
import { useUpdate } from '../context/UpdateContext';
import { useTranslation } from 'react-i18next';
import { RELEASES_URL, openExternalUrl } from '../utils/electron';
import { describeUpdateError } from './updateErrorText';

interface UpdateProgressProps {
    /** Whether to show the component */
    show: boolean;
    /** Callback when user dismisses the notification */
    onDismiss: () => void;
}

type UpdateStatus = 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'error';

export function UpdateProgress({ show, onDismiss }: UpdateProgressProps) {
    const { t } = useTranslation();
    const {
        checking,
        updateAvailable,
        updateVersion,
        downloadProgress,
        updateDownloaded,
        error,
        errorReason,
        manualDownload,
        checkForUpdates,
        downloadUpdate,
        installUpdate,
    } = useUpdate();

    const [isDownloading, setIsDownloading] = useState(false);
    const [downloadSpeed, setDownloadSpeed] = useState<string | null>(null);
    const [lastProgress, setLastProgress] = useState(0);
    const [lastTime, setLastTime] = useState(Date.now());

    // Determine current status
    const getStatus = (): UpdateStatus => {
        if (error) return 'error';
        if (updateDownloaded) return 'downloaded';
        if (downloadProgress !== null && downloadProgress > 0) return 'downloading';
        if (updateAvailable) return 'available';
        if (checking) return 'checking';
        return 'idle';
    };

    const status = getStatus();

    // Calculate download speed
    useEffect(() => {
        if (downloadProgress !== null && downloadProgress > lastProgress) {
            const now = Date.now();
            const timeDiff = (now - lastTime) / 1000; // seconds
            const progressDiff = downloadProgress - lastProgress;

            if (timeDiff > 0 && progressDiff > 0) {
                // Rough estimate: assume ~100MB update
                const mbPerSecond = (progressDiff / 100) * 100 / timeDiff;
                if (mbPerSecond >= 1) {
                    setDownloadSpeed(`${mbPerSecond.toFixed(1)} MB/s`);
                } else {
                    setDownloadSpeed(`${(mbPerSecond * 1024).toFixed(0)} KB/s`);
                }
            }

            setLastProgress(downloadProgress);
            setLastTime(now);
        }
    }, [downloadProgress]);

    // Reset when starting download
    useEffect(() => {
        if (status === 'downloading' && !isDownloading) {
            setIsDownloading(true);
            setLastProgress(0);
            setLastTime(Date.now());
        } else if (status !== 'downloading') {
            setIsDownloading(false);
        }
    }, [status]);

    if (!show || status === 'idle') return null;

    const handleDownload = () => {
        downloadUpdate();
    };

    const handleInstall = () => {
        installUpdate();
    };

    // Status-specific content
    const renderContent = () => {
        switch (status) {
            case 'checking':
                return (
                    <div className="flex items-center gap-3">
                        <div className="p-2 rounded-full bg-blue-500/20">
                            <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />
                        </div>
                        <div className="flex-1">
                            <p className="font-medium text-sm">{t('updates.checking', { defaultValue: 'Checking for updates...' })}</p>
                            <p className="text-xs text-zinc-400">{t('updates.pleaseWait', { defaultValue: 'Please wait' })}</p>
                        </div>
                    </div>
                );

            case 'available':
                return (
                    <div className="flex items-center gap-3">
                        <div className="p-2 rounded-full bg-emerald-500/20">
                            <Sparkles className="w-5 h-5 text-emerald-400" />
                        </div>
                        <div className="flex-1">
                            <p className="font-medium text-sm">{t('updates.availableTitle', { defaultValue: 'Update available!' })}</p>
                            <p className="text-xs text-zinc-400">{t('updates.readyToDownload', { defaultValue: 'Version {{version}} is ready to download', version: updateVersion })}</p>
                        </div>
                        <button
                            onClick={manualDownload ? () => openExternalUrl(RELEASES_URL) : handleDownload}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500 hover:bg-emerald-600 text-white transition-colors flex items-center gap-1.5"
                        >
                            {manualDownload ? <ExternalLink className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                            {manualDownload ? t('settings.system.updates.openRelease', { defaultValue: 'Open download page' }) : t('common.download', { defaultValue: 'Download' })}
                        </button>
                    </div>
                );

            case 'downloading':
                return (
                    <div className="space-y-2">
                        <div className="flex items-center gap-3">
                            <div className="p-2 rounded-full bg-blue-500/20">
                                <Download className="w-5 h-5 text-blue-400 animate-pulse" />
                            </div>
                            <div className="flex-1">
                                <p className="font-medium text-sm">{t('updates.downloading', { defaultValue: 'Downloading update...' })}</p>
                                <p className="text-xs text-zinc-400">
                                    {t('updates.percentComplete', { defaultValue: '{{percent}}% complete', percent: Math.round(downloadProgress || 0) })}
                                    {downloadSpeed && ` • ${downloadSpeed}`}
                                </p>
                            </div>
                        </div>
                        <div className="h-1.5 bg-zinc-700 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full transition-all duration-300 ease-out"
                                style={{ width: `${downloadProgress || 0}%` }}
                            />
                        </div>
                    </div>
                );

            case 'downloaded':
                return (
                    <div className="flex items-center gap-3">
                        <div className="p-2 rounded-full bg-emerald-500/20">
                            <CheckCircle className="w-5 h-5 text-emerald-400" />
                        </div>
                        <div className="flex-1">
                            <p className="font-medium text-sm">{t('updates.readyTitle', { defaultValue: 'Update ready!' })}</p>
                            <p className="text-xs text-zinc-400">{t('updates.restartHint', { defaultValue: 'Restart to complete the installation' })}</p>
                        </div>
                        <button
                            onClick={handleInstall}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500 hover:bg-emerald-600 text-white transition-colors flex items-center gap-1.5"
                        >
                            <RefreshCw className="w-3.5 h-3.5" />
                            {t('updates.restartNow', { defaultValue: 'Restart Now' })}
                        </button>
                    </div>
                );

            case 'error': {
                const { title, detail, tampered, canRetry } = describeUpdateError(t, errorReason, error ?? '');
                const Icon = tampered ? ShieldAlert : AlertCircle;
                return (
                    <div className="flex flex-col gap-3" role="alert">
                        <div className="flex items-start gap-3 pe-6">
                            <div className="p-2 rounded-full bg-red-500/20">
                                <Icon className="w-5 h-5 text-red-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="font-medium text-sm">{title}</p>
                                <p className="text-xs text-zinc-400 break-words line-clamp-6">{detail}</p>
                            </div>
                        </div>
                        {canRetry && (
                            <button
                                onClick={updateAvailable ? downloadUpdate : checkForUpdates}
                                className="w-full px-3 py-2 rounded-lg text-xs font-medium bg-zinc-700 hover:bg-zinc-600 text-white transition-colors flex items-center justify-center gap-2"
                            >
                                <RefreshCw className="w-3.5 h-3.5" />
                                {t('common.retry')}
                            </button>
                        )}
                    </div>
                );
            }

            default:
                return null;
        }
    };

    return (
        <div className="fixed bottom-20 end-4 z-50 animate-in slide-in-from-right-5 fade-in duration-300">
            <div className="relative bg-zinc-900/95 backdrop-blur-xl border border-zinc-700 rounded-2xl shadow-2xl p-4 min-w-[320px] max-w-[400px]">
                {/* Close button */}
                <button aria-label={t('common.close')}
                    onClick={onDismiss}
                    className="absolute top-2 end-2 p-1 rounded-full hover:bg-zinc-700/50 transition-colors text-zinc-400 hover:text-zinc-200"
                >
                    <X className="w-4 h-4" />
                </button>

                {renderContent()}
            </div>
        </div>
    );
}
