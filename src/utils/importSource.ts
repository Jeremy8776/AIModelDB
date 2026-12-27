/**
 * Fetches the raw bytes for "Import from URL".
 *
 * On desktop the main process does the request, with its own address checks and
 * size limit. In a browser the page fetches directly, and local addresses are
 * refused here.
 */

export interface ImportSource {
    data: Uint8Array;
    /** File name or path, used for its extension. */
    name: string;
}

/** A Google Sheets link becomes its workbook export, so every tab is included. */
export function resolveImportUrl(input: string): string {
    const url = new URL(input.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only http and https addresses can be imported.');
    const sheetId = url.hostname === 'docs.google.com' ? /\/spreadsheets\/d\/([^/]+)/.exec(url.pathname)?.[1] : undefined;
    return sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx` : url.href;
}

export async function fetchImportSource(input: string): Promise<ImportSource> {
    const target = resolveImportUrl(input);
    const { pathname, hostname } = new URL(target);

    if (window.electronAPI?.proxyImportUrl) {
        const response = await window.electronAPI.proxyImportUrl(target);
        if (!response.success || response.base64 === undefined) throw new Error(response.error || 'Failed to fetch URL');
        return { data: Uint8Array.from(atob(response.base64), char => char.charCodeAt(0)), name: pathname };
    }

    const host = hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local')) {
        throw new Error('Private or loopback URLs are not allowed.');
    }
    const response = await fetch(target);
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    return { data: new Uint8Array(await response.arrayBuffer()), name: pathname };
}
