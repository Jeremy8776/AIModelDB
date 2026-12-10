/**
 * The one notice shown in the hosted (GitHub Pages) build: this is the offline web
 * version, and the desktop app has sync, validation and API features.
 *
 * Renders nothing outside the hosted build. Dismissal is remembered in localStorage;
 * if storage is not available the notice simply comes back on the next visit.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, X } from 'lucide-react';
import { DESKTOP_DOWNLOAD_URL, isHostedBuild } from '../utils/hosted';

export const HOSTED_NOTICE_KEY = 'aiModelDB_hostedNoticeDismissed';

function wasDismissed(): boolean {
    try {
        return localStorage.getItem(HOSTED_NOTICE_KEY) === '1';
    } catch {
        return false;
    }
}

export function HostedNotice() {
    const { t } = useTranslation();
    const [dismissed, setDismissed] = useState(wasDismissed);

    if (!isHostedBuild() || dismissed) return null;

    const dismiss = () => {
        setDismissed(true);
        try {
            localStorage.setItem(HOSTED_NOTICE_KEY, '1');
        } catch {
            // Storage blocked: the notice returns on the next visit.
        }
    };

    return (
        <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-border bg-bg-card px-4 py-2 text-xs text-text">
            <span>{t('hosted.notice')}</span>
            <a
                href={DESKTOP_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-accent underline underline-offset-2"
            >
                <Download className="size-3" />
                {t('hosted.download')}
            </a>
            <button
                type="button"
                onClick={dismiss}
                aria-label={t('hosted.dismiss')}
                title={t('hosted.dismiss')}
                className="rounded p-1 text-text-secondary hover:bg-bg-input hover:text-text"
            >
                <X className="size-3.5" />
            </button>
        </div>
    );
}
