/** "Report a problem" opens the form with the version and the system, and never the error itself. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProblemActions } from './ProblemActions';
import { GlobalErrorBoundary } from './GlobalErrorBoundary';

const openExternal = vi.fn();
const writeText = vi.fn(async () => {});

beforeEach(() => {
    window.electronAPI = {
        isElectron: true, openExternal, getAppVersion: async () => '1.2.3',
        getSystemInfo: async () => ({ platform: 'win32', version: '10.0.26300', arch: 'x64' }),
    } as unknown as ElectronAPI;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});
afterEach(() => { delete window.electronAPI; vi.clearAllMocks(); vi.restoreAllMocks(); });

describe('ProblemActions', () => {
    it('sends the browser to the form with nothing but the version and the system', async () => {
        render(<ProblemActions details="secret server name" />);
        fireEvent.click(screen.getByRole('button', { name: 'Report a problem' }));
        await waitFor(() => expect(openExternal).toHaveBeenCalledTimes(1));
        const url = new URL(openExternal.mock.calls[0][0]);
        expect(url.origin + url.pathname).toBe('https://github.com/Jeremy8776/AIModelDB/issues/new');
        expect(Object.fromEntries(url.searchParams)).toEqual({ template: 'bug_report.yml', version: '1.2.3', system: 'Windows 10.0.26300 (x64)' });
    });

    it('copies the details, and says when it cannot', async () => {
        render(<ProblemActions details="it broke" />);
        fireEvent.click(screen.getByRole('button', { name: 'Copy error details' }));
        await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copied'));
        expect(writeText).toHaveBeenCalledWith('AI Model DB 1.2.3\nWindows 10.0.26300 (x64)\n\nit broke');
        writeText.mockRejectedValueOnce(new Error('denied'));
        fireEvent.click(screen.getByRole('button', { name: 'Copy error details' }));
        await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Could not copy'));
    });

    it('is on the crash screen, and still works when the bridge is broken', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        window.electronAPI!.getAppVersion = async () => { throw new Error('gone'); };
        const Broken = () => { throw new Error('render failed'); };
        render(<GlobalErrorBoundary><Broken /></GlobalErrorBoundary>);
        fireEvent.click(screen.getByRole('button', { name: 'Report a problem' }));
        await waitFor(() => expect(openExternal).toHaveBeenCalledTimes(1));
    });
});
