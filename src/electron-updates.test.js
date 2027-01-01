/** Update controller: background checks at launch and daily, quiet background failures, reasons, verified installs only. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'events';
import { createUpdateController, BACKGROUND_CHECK_DELAY_MS, BACKGROUND_CHECK_EVERY_MS } from '../electron/updates.js';

const INFO = { version: '9.9.9', downloadedFile: '/tmp/AI-Model-DB-Setup.exe' };

function setup({ platform = 'win32', isDev = false, verdict = { ok: true } } = {}) {
    const autoUpdater = Object.assign(new EventEmitter(), {
        checkForUpdates: vi.fn(async () => null), downloadUpdate: vi.fn(async () => []), quitAndInstall: vi.fn(), addQuitHandler: vi.fn(),
    });
    const deps = { send: vi.fn(), verify: vi.fn(async () => verdict), removeFile: vi.fn(async () => {}), beforeInstall: vi.fn(), installFailed: vi.fn() };
    const updates = createUpdateController({ autoUpdater, isDev, platform, ...deps });
    const errors = () => deps.send.mock.calls.filter(([status]) => status === 'update-error').map(([, data]) => data);
    return { autoUpdater, updates, errors, ...deps };
}
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('checks', () => {
    it('runs one background check after launch', () => {
        vi.useFakeTimers();
        const { updates, autoUpdater } = setup();
        updates.scheduleBackgroundCheck();
        updates.scheduleBackgroundCheck();
        vi.advanceTimersByTime(BACKGROUND_CHECK_DELAY_MS * 3);
        expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    });

    it('checks again every day, until a verified update waits', async () => {
        vi.useFakeTimers();
        const { updates, autoUpdater } = setup();
        updates.scheduleBackgroundCheck();
        vi.advanceTimersByTime(BACKGROUND_CHECK_EVERY_MS * 2);
        expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(3);
        autoUpdater.emit('update-downloaded', INFO);
        await flush();
        vi.advanceTimersByTime(BACKGROUND_CHECK_EVERY_MS * 2);
        expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(3);
    });

    it('marks a failed background check as background and a failed manual one as not', () => {
        const { updates, autoUpdater, errors } = setup();
        autoUpdater.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED'));
        updates.check();
        autoUpdater.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED'));
        autoUpdater.emit('error', new Error('later, unrelated'));
        expect(errors().map((e) => [e.reason, e.background])).toEqual([['update-failed', true], ['update-failed', false], ['update-failed', true]]);
    });

    it('answers a manual check in a dev build instead of leaving the spinner on', () => {
        const { updates, autoUpdater, errors } = setup({ isDev: true });
        updates.check();
        expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
        expect(errors()).toEqual([expect.objectContaining({ reason: 'dev-build', background: false })]);
    });
});

describe('downloaded updates', () => {
    it('installs only a file that passed verification', async () => {
        const { updates, autoUpdater, errors, send, beforeInstall } = setup();
        expect(autoUpdater.autoInstallOnAppQuit).toBe(false);
        updates.install();
        expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
        expect(errors()[0].reason).toBe('not-verified');
        autoUpdater.emit('update-downloaded', INFO);
        await flush();
        expect(autoUpdater.autoInstallOnAppQuit).toBe(true);
        expect(send).toHaveBeenLastCalledWith('update-downloaded', INFO);
        updates.install();
        expect(beforeInstall.mock.invocationCallOrder[0]).toBeLessThan(autoUpdater.quitAndInstall.mock.invocationCallOrder[0]);
    });

    it('sends the reason for a rejected file, deletes a bad one, and always shows it', async () => {
        for (const [reason, discard] of [['signature-mismatch', true], ['bad-signature-format', true], ['signature-unavailable', false]]) {
            const { updates, autoUpdater, errors, removeFile } = setup({ verdict: { ok: false, reason, message: 'no', discard } });
            autoUpdater.emit('update-downloaded', INFO); // a background download
            await flush();
            expect(errors()).toEqual([{ reason, message: 'no', background: false }]);
            expect(removeFile).toHaveBeenCalledTimes(discard ? 1 : 0);
            expect(autoUpdater.autoInstallOnAppQuit).toBe(false);
            updates.install();
            expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
        }
    });

    it('reports a failed install and takes the instance lock back', async () => {
        const { updates, autoUpdater, errors, installFailed } = setup();
        autoUpdater.emit('update-downloaded', INFO);
        await flush();
        updates.install();
        autoUpdater.emit('error', new Error('spawn failed'));
        expect(errors()).toEqual([expect.objectContaining({ background: false })]);
        expect(installFailed).toHaveBeenCalledTimes(1);
    });
});

describe('replay after a page load', () => {
    it('sends the last update state again, and nothing after an error', async () => {
        const { updates, autoUpdater, send } = setup();
        updates.replay();
        expect(send).not.toHaveBeenCalled();
        autoUpdater.emit('update-available', { version: '9.9.9' });
        autoUpdater.emit('download-progress', { percent: 5 });
        send.mockClear();
        updates.replay();
        expect(send).toHaveBeenCalledWith('update-available', { version: '9.9.9', manualDownload: false });
        autoUpdater.emit('error', new Error('x'));
        send.mockClear();
        updates.replay();
        expect(send).not.toHaveBeenCalled();
    });
});

describe('macOS', () => {
    it('announces a new version without downloading it', () => {
        const { updates, autoUpdater, send } = setup({ platform: 'darwin' });
        expect(autoUpdater.autoDownload).toBe(false);
        autoUpdater.emit('update-available', { version: '9.9.9' });
        expect(send).toHaveBeenCalledWith('update-available', { version: '9.9.9', manualDownload: true });
        updates.download();
        expect(autoUpdater.downloadUpdate).not.toHaveBeenCalled();
        expect(setup().autoUpdater.autoDownload).toBe(true);
    });
});
