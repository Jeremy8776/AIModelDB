// Helpers around window.electronAPI (the preload bridge)
import { isHttpUrl } from './external-links';

export const RELEASES_URL = 'https://github.com/Jeremy8776/AIModelDB/releases/latest';

/** Failure codes that mean the downloaded update, or its signature, was altered. */
const TAMPERED_REASONS = new Set(['signature-mismatch', 'bad-signature-format']);

export function isTamperedUpdate(reason: string | null | undefined): boolean {
    return typeof reason === 'string' && TAMPERED_REASONS.has(reason);
}

// Window.electronAPI type is declared in src/types/electron.d.ts

/**
 * Check if running inside Electron
 */
export function isElectron(): boolean {
    return typeof window !== 'undefined' &&
        window.electronAPI !== undefined &&
        window.electronAPI.isElectron === true;
}

/**
 * Open URL in external browser (works in both Electron and web)
 */
export function openExternalUrl(url: string): void {
    if (isElectron() && window.electronAPI?.openExternal) {
        window.electronAPI.openExternal(url); // main validates the scheme
    } else if (isHttpUrl(url)) {
        window.open(url, '_blank', 'noopener,noreferrer');
    }
}

/**
 * Get app version (in Electron) or return fallback
 */
export async function getAppVersion(): Promise<string> {
    if (isElectron() && window.electronAPI?.getAppVersion) {
        return window.electronAPI.getAppVersion();
    }
    return __APP_VERSION__; // Fallback for web (injected from package.json at build time)
}

/**
 * Get platform (in Electron) or return 'web'
 */
export async function getPlatform(): Promise<string> {
    if (isElectron() && window.electronAPI?.getPlatform) {
        return window.electronAPI.getPlatform();
    }
    return 'web';
}
