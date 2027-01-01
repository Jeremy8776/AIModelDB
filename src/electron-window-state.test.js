/** Window size and place: remembered, refused when the screen is gone, and right after a hidden start. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import { createWindowState, DEFAULT_SIZE, SAVE_DELAY_MS } from '../electron/window-state.js';

const LEFT = { workArea: { x: 0, y: 0, width: 2560, height: 1400 } };
const RIGHT = { workArea: { x: 2560, y: 0, width: 1920, height: 1040 } };
let file;

const open = (displays = [LEFT, RIGHT]) => createWindowState({
    file, screen: { getAllDisplays: () => displays, getPrimaryDisplay: () => displays[0] },
});
function fakeWindow(bounds) {
    const win = Object.assign(new EventEmitter(), { bounds, getNormalBounds: () => win.bounds, isDestroyed: () => false });
    return win;
}
function saveWith(bounds, ...events) {
    const state = open();
    const win = fakeWindow(bounds);
    state.watch(win);
    for (const event of events) win.emit(event);
    win.emit('close');
}

beforeEach(() => { file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'window-state-')), 'window.json'); });
afterEach(() => { vi.useRealTimers(); fs.rmSync(path.dirname(file), { recursive: true, force: true }); });

describe('window state', () => {
    it('starts with the default size, cut to a small screen', () => {
        expect(open().bounds()).toEqual(DEFAULT_SIZE);
        expect(open([{ workArea: { x: 0, y: 0, width: 1366, height: 728 } }]).bounds()).toEqual({ width: 1366, height: 728 });
    });

    it('opens where it was closed, also on the second screen', () => {
        const bounds = { x: 2700, y: 50, width: 1200, height: 800 };
        saveWith(bounds);
        expect(open().bounds()).toEqual(bounds);
        expect(open().isMaximised()).toBe(false);
    });

    it('keeps the size but not the place when that screen is gone', () => {
        saveWith({ x: 2700, y: 50, width: 1200, height: 800 });
        expect(open([LEFT]).bounds()).toEqual({ width: 1200, height: 800 });
    });

    it('does not use a place where the title bar is out of reach', () => {
        saveWith({ x: 100, y: -300, width: 1200, height: 800 });
        expect(open([LEFT]).bounds()).toEqual({ width: 1200, height: 800 });
    });

    it('remembers maximised with the normal size, also through a start that showed no window', () => {
        const bounds = { x: 10, y: 10, width: 1200, height: 800 };
        saveWith(bounds, 'maximize');
        expect(open().isMaximised()).toBe(true);
        expect(open().bounds()).toEqual(bounds);
        saveWith(bounds); // hidden start: no event came
        expect(open().isMaximised()).toBe(true);
        saveWith(bounds, 'unmaximize');
        expect(open().isMaximised()).toBe(false);
    });

    it('saves once after a drag, and not for every step of it', () => {
        vi.useFakeTimers();
        const state = open();
        const win = fakeWindow({ x: 1, y: 1, width: 1100, height: 800 });
        state.watch(win);
        for (let x = 0; x < 20; x++) { win.bounds = { ...win.bounds, x }; win.emit('move'); }
        expect(fs.existsSync(file)).toBe(false);
        vi.advanceTimersByTime(SAVE_DELAY_MS);
        expect(JSON.parse(fs.readFileSync(file, 'utf8')).bounds.x).toBe(19);
    });

    it('ignores a file with nonsense in it', () => {
        fs.writeFileSync(file, '{"bounds":{"x":"a","y":1e999},"maximised":"yes"}');
        expect(open().bounds()).toEqual(DEFAULT_SIZE);
        expect(open().isMaximised()).toBe(false);
    });
});
