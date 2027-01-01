/** The log file (redaction, size, flood) and what happens when the page process dies. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import { EventEmitter } from 'events';
import { createAppLog, LOG_FILE, OLD_LOG_FILE, MAX_ENTRIES_PER_MINUTE } from '../electron/app-log.js';
import { createCrashGuard, logMainProcessErrors, CRASH_WINDOW_MS } from '../electron/crash-guard.js';

describe('log file', () => {
    let dir;
    let time;
    const read = (name = LOG_FILE) => fs.readFileSync(path.join(dir, name), 'utf8');
    const open = (options) => createAppLog({ dir, home: 'C:\\Users\\someone', now: () => time, ...options });
    beforeEach(() => { dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'app-log-')), 'logs'); time = Date.UTC(2027, 0, 1); });
    afterEach(() => { fs.rmSync(path.dirname(dir), { recursive: true, force: true }); });

    it('writes no keys and no user name', () => {
        const key = `sk-${'a1b2c3d4'.repeat(4)}`;
        open().write('error', 'failed for %s in C:\\Users\\someone\\x and C:/Users/someone/y', key, new Error(`api_key=${key}`));
        expect(read()).not.toContain('a1b2c3d4');
        expect(read()).not.toContain('someone');
        expect(read()).toMatch(/^2027-01-01T00:00:00\.000Z error failed for \[redacted\] in ~/);
    });

    it('hides the home folder in a real file error, in JSON and in a file address', () => {
        const home = path.join(path.dirname(dir), 'some one');
        let error;
        try { fs.readFileSync(path.join(home, 'gone.json')); } catch (e) { error = e; }
        const log = open({ home });
        log.write('error', 'cannot read', error);
        log.write('error', JSON.stringify(JSON.stringify({ home })), pathToFileURL(home).href, home.toUpperCase());
        expect(read()).toContain('ENOENT');
        expect(read()).not.toMatch(/some( |%20)one/i);
    });

    it('leaves the text alone when there is no home folder to hide', () => {
        for (const home of ['', '/']) open({ home }).write('info', 'a/b');
        expect(read().match(/a\/b/g)).toHaveLength(2);
    });

    it('takes warnings and errors of the main process and of the page, and leaves the rest', () => {
        const log = open();
        const target = { warn: vi.fn(), error: vi.fn(), log: vi.fn() };
        const { error } = target;
        log.captureConsole(target);
        target.error('[MCP] broke');
        target.log('chatter');
        const page = new EventEmitter();
        log.watchPage(page);
        page.emit('console-message', { level: 'error', message: 'Uncaught Error: x\n  at y' });
        page.emit('console-message', { level: 'info', message: 'hello' });
        expect(error).toHaveBeenCalledWith('[MCP] broke');
        expect(read().split('\n').filter(Boolean)).toEqual([
            expect.stringContaining('error [MCP] broke'), expect.stringContaining('error [Page] Uncaught Error: x'), '      at y',
        ]);
    });

    it('keeps one old file, and goes on with the size it finds', () => {
        for (let i = 0; i < 12; i++) open({ maxBytes: 300 }).write('info', `line ${i}`, 'x'.repeat(40));
        expect(fs.readdirSync(dir).sort()).toEqual([LOG_FILE, OLD_LOG_FILE].sort());
        expect(read()).toContain('line 11');
        expect(read().length).toBeLessThanOrEqual(300);
    });

    it('cuts a flood and says so', () => {
        const log = open();
        for (let i = 0; i < MAX_ENTRIES_PER_MINUTE + 50; i++) log.write('warn', 'again');
        time += 60_000;
        log.write('info', 'later');
        expect(read()).toContain('50 more lines were left out');
        expect(read().match(/again/g)).toHaveLength(MAX_ENTRIES_PER_MINUTE);
    });

    it('does not throw when the disk refuses', () => {
        fs.writeFileSync(dir, 'a file where the folder should be');
        expect(() => open().write('error', 'x')).not.toThrow();
    });
});

describe('crash guard', () => {
    const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
    function setup({ answer = 0, visible = true } = {}) {
        const app = Object.assign(new EventEmitter(), { quit: vi.fn() });
        const dialog = { showMessageBox: vi.fn(async () => ({ response: answer })) };
        const log = { write: vi.fn() };
        const clock = { time: 0 };
        const win = Object.assign(new EventEmitter(), {
            webContents: Object.assign(new EventEmitter(), { reload: vi.fn() }), isDestroyed: () => false, isVisible: () => visible,
        });
        const guard = createCrashGuard({ app, dialog, log, now: () => clock.time });
        guard.watchWindow(win);
        const crash = async (reason = 'crashed') => { win.webContents.emit('render-process-gone', {}, { reason, exitCode: 5 }); await tick(); };
        return { app, dialog, log, clock, win, guard, crash, reload: win.webContents.reload };
    }

    it('loads the page again after a crash, and not when the process ended normally or the app quits', async () => {
        const { app, crash, reload, log } = setup();
        await crash('clean-exit');
        expect(reload).not.toHaveBeenCalled();
        await crash('oom');
        expect(reload).toHaveBeenCalledTimes(1);
        expect(log.write).toHaveBeenCalledWith('error', expect.any(String), 'oom', 5);
        app.emit('before-quit');
        await crash();
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('asks after the third crash in a short time, in the language of the app', async () => {
        const { crash, reload, dialog, guard, win, app } = setup();
        guard.setLabels({ crashTitle: 'Titel', unknown: 'x', quit: 7 });
        await crash(); await crash();
        expect(dialog.showMessageBox).not.toHaveBeenCalled();
        await crash();
        expect(dialog.showMessageBox).toHaveBeenCalledExactlyOnceWith(win, expect.objectContaining({ message: 'Titel', buttons: ['Load again', 'Quit'] }));
        expect(reload).toHaveBeenCalledTimes(3);
        expect(app.quit).not.toHaveBeenCalled();
        await crash(); // the count starts again after the answer
        expect(dialog.showMessageBox).toHaveBeenCalledTimes(1);
    });

    it('quits when the user says so, and asks without a parent when the window is hidden', async () => {
        const { crash, reload, dialog, app } = setup({ answer: 1, visible: false });
        await crash(); await crash(); await crash();
        expect(dialog.showMessageBox).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
        expect(app.quit).toHaveBeenCalled();
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('does not count crashes that lie far apart', async () => {
        const { crash, clock, dialog, reload } = setup();
        for (let i = 0; i < 5; i++) { await crash(); clock.time += CRASH_WINDOW_MS; }
        expect(dialog.showMessageBox).not.toHaveBeenCalled();
        expect(reload).toHaveBeenCalledTimes(5);
    });

    it('only logs errors of the main process', () => {
        const fake = new EventEmitter();
        const log = { write: vi.fn() };
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        logMainProcessErrors({ process: fake, log });
        fake.emit('uncaughtExceptionMonitor', new Error('x'), 'uncaughtException');
        fake.emit('unhandledRejection', 'why');
        expect(log.write).toHaveBeenCalledTimes(1);
        expect(error).toHaveBeenCalledWith(expect.any(String), 'why');
        error.mockRestore();
    });
});
