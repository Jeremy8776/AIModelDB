/** Update events from the main process through UpdateContext to the pop-up and Settings > System. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key }),
}));
vi.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings: {} }) }));

import { UpdateProvider } from '../context/UpdateContext';
import { UpdateProgress } from './UpdateProgress';
import { SystemSection } from './settings/SystemSection';
import { RELEASES_URL } from '../utils/electron';

const listeners = new Set<(event: UpdateStatusEvent) => void>();
const api = {
    isElectron: true,
    getAppVersion: async () => '1.0.0',
    getPlatform: async () => 'win32',
    openExternal: vi.fn(),
    checkForUpdates: vi.fn(),
    downloadUpdate: vi.fn(),
    installUpdate: vi.fn(),
    onUpdateStatus: (listener: (event: UpdateStatusEvent) => void) => {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
};
const send = (event: UpdateStatusEvent) => act(() => { listeners.forEach((listener) => listener(event)); });
const popup = (settingsOpen = false) => (
    <UpdateProvider>
        <UpdateProgress show onDismiss={() => {}} />
        {settingsOpen && <SystemSection />}
    </UpdateProvider>
);

beforeEach(() => { (window as unknown as { electronAPI: unknown }).electronAPI = api; });
afterEach(() => {
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
    listeners.clear();
    vi.clearAllMocks();
});

describe('update errors', () => {
    it('warns about a tampered update and offers no download, retry or link', () => {
        for (const reason of ['signature-mismatch', 'bad-signature-format']) {
            const { unmount } = render(popup());
            send({ status: 'update-available', version: '2.0.0' });
            send({ status: 'update-error', reason, message: 'The update did not match its signature.', background: false });
            expect(screen.getByText('Update blocked')).toBeInTheDocument();
            expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['common.close']);
            expect(screen.queryByText(/Download/)).toBeNull();
            unmount();
        }
    });

    it('offers Retry when the signature could not be fetched', () => {
        render(popup());
        send({ status: 'update-available', version: '2.0.0' });
        send({ status: 'update-error', reason: 'signature-unavailable', message: 'x', background: false });
        fireEvent.click(screen.getByText('common.retry'));
        expect(api.downloadUpdate).toHaveBeenCalledTimes(1);
        expect(screen.queryByText('Update failed')).toBeNull();
    });

    it('stays quiet when a background check fails, and clears a stuck progress bar', () => {
        const { container } = render(popup());
        send({ status: 'checking-for-update' });
        send({ status: 'update-error', reason: 'update-failed', message: 'net::ERR_INTERNET_DISCONNECTED', background: true });
        expect(container).toBeEmptyDOMElement();
        send({ status: 'update-available', version: '2.0.0' });
        send({ status: 'download-progress', percent: 40 });
        send({ status: 'update-error', reason: 'update-failed', message: 'reset', background: true });
        expect(screen.getByText('Update available!')).toBeInTheDocument();
    });

    it('shows a failed manual check', () => {
        render(popup());
        send({ status: 'update-error', reason: 'update-failed', message: 'net::ERR_FAILED', background: false });
        expect(screen.getByText('net::ERR_FAILED')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.retry'));
        expect(api.checkForUpdates).toHaveBeenCalledTimes(1);
    });
});

describe('update subscription', () => {
    it('does not start a check of its own', () => {
        vi.useFakeTimers();
        render(popup());
        act(() => { vi.advanceTimersByTime(10000); });
        expect(api.checkForUpdates).not.toHaveBeenCalled();
        vi.useRealTimers();
    });

    it('still announces a ready update after Settings > System was opened and closed', async () => {
        const { rerender } = render(popup(true));
        await act(async () => { await Promise.resolve(); });
        rerender(popup(false));
        send({ status: 'update-downloaded', version: '2.0.0' });
        fireEvent.click(screen.getByText('Restart Now'));
        expect(api.installUpdate).toHaveBeenCalledTimes(1);
    });

    it('removes its listener when it unmounts', () => {
        const { unmount } = render(popup());
        expect(listeners.size).toBe(1);
        unmount();
        expect(listeners.size).toBe(0);
    });
});

describe('platforms that cannot update themselves', () => {
    it('links to the release page instead of downloading', () => {
        render(popup());
        send({ status: 'update-available', version: '2.0.0', manualDownload: true });
        fireEvent.click(screen.getByText('Open download page'));
        expect(api.openExternal).toHaveBeenCalledWith(RELEASES_URL);
        expect(api.downloadUpdate).not.toHaveBeenCalled();
    });
});

describe('Settings > System', () => {
    const open = async () => {
        render(<UpdateProvider><SystemSection /></UpdateProvider>);
        await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    };

    it('says when the app is up to date after a check', async () => {
        await open();
        fireEvent.click(screen.getByText('settings.system.updates.check'));
        expect(api.checkForUpdates).toHaveBeenCalledTimes(1);
        send({ status: 'update-not-available' });
        expect(screen.getByRole('status')).toHaveTextContent('settings.system.updates.latest');
    });

    it('shows the security warning, without the download card', async () => {
        await open();
        send({ status: 'update-available', version: '2.0.0' });
        expect(screen.getByText('settings.system.updates.download')).toBeInTheDocument();
        send({ status: 'update-error', reason: 'signature-mismatch', message: 'x', background: false });
        expect(screen.getByRole('alert')).toHaveTextContent('Update blocked');
        expect(screen.queryByText('settings.system.updates.download')).toBeNull();
    });
});
