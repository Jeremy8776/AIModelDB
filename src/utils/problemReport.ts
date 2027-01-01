/**
 * "Report a problem": opens a GitHub form in the browser.
 *
 * Invariant: the address holds the app version and the system, and nothing else. An error text
 * can hold names from the user's database, so it goes to the clipboard, where the user can read
 * it first. The form is .github/ISSUE_TEMPLATE/bug_report.yml; `version` and `system` are the
 * ids of its fields.
 */
import { getAppVersion, openExternalUrl } from './electron';

const NEW_ISSUE_URL = 'https://github.com/Jeremy8776/AIModelDB/issues/new';
const SYSTEM_NAMES: Record<string, string> = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };

async function aboutThisCopy(): Promise<{ version: string; system: string }> {
    let version = '';
    let system = 'Web';
    // A crash screen uses this, so a broken bridge must not stop the report.
    try { version = await getAppVersion(); } catch { /* the user can fill it in */ }
    try {
        const info = await window.electronAPI?.getSystemInfo?.();
        if (info) system = `${SYSTEM_NAMES[info.platform] ?? info.platform} ${info.version} (${info.arch})`;
    } catch { /* as above */ }
    return { version, system };
}

export async function openProblemReport(): Promise<void> {
    const { version, system } = await aboutThisCopy();
    openExternalUrl(`${NEW_ISSUE_URL}?${new URLSearchParams({ template: 'bug_report.yml', version, system })}`);
}

/** The text behind "Copy error details". */
export async function problemDetails(text: string): Promise<string> {
    const { version, system } = await aboutThisCopy();
    return `AI Model DB ${version}\n${system}\n\n${text}`;
}
