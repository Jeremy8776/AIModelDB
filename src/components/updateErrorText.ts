/**
 * What to tell the user about a failed update, by the reason code the main process sends
 * (electron/updates.js). Shared by the pop-up and Settings > System.
 *
 * Invariant: `tampered` never comes with a retry or a download link. The same release that
 * failed the signature check must not be offered again, least of all to install by hand.
 */
import type { TFunction } from 'i18next';
import { isTamperedUpdate } from '../utils/electron';

export interface UpdateErrorText {
    title: string;
    detail: string;
    tampered: boolean;
    canRetry: boolean;
}

const RETRY_REASONS = new Set(['signature-unavailable', 'unreadable-file', 'update-failed']);

export function describeUpdateError(t: TFunction, reason: string | null, message: string): UpdateErrorText {
    if (isTamperedUpdate(reason)) {
        return {
            title: t('settings.system.updates.tamperedTitle', { defaultValue: 'Update blocked' }),
            detail: t('settings.system.updates.tamperedDesc', {
                defaultValue: 'This update failed its security check, so it was deleted and nothing was installed. Do not install this version by hand.',
            }),
            tampered: true,
            canRetry: false,
        };
    }
    return {
        title: t('settings.system.updates.failedTitle', { defaultValue: 'Update failed' }),
        detail: reason === 'signature-unavailable'
            ? t('settings.system.updates.unverifiedDesc', {
                defaultValue: 'The update could not be verified because its signature did not download. Nothing was installed. Check your connection and try again.',
            })
            : message,
        tampered: false,
        canRetry: reason !== null && RETRY_REASONS.has(reason),
    };
}
