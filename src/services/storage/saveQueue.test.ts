import { describe, expect, it, vi } from 'vitest';
import { readWithRetry } from './readWithRetry';
import { createSaveQueue } from './saveQueue';

const gate = () => {
    let open = () => { };
    const passed = new Promise<void>(resolve => { open = resolve; });
    return { open, passed };
};

describe('createSaveQueue', () => {
    it('runs one save at a time and skips values that are already out of date', async () => {
        const first = gate();
        const started: string[] = [];
        const queue = createSaveQueue<string>(async value => {
            started.push(value);
            if (value === 'a') await first.passed;
        });
        void queue.push('a');
        void queue.push('b');
        const done = queue.push('c');
        await Promise.resolve();
        expect(started).toEqual(['a']);
        first.open();
        await done;
        expect(started).toEqual(['a', 'c']);
    });

    it('settle drops what waits and resolves after the running save', async () => {
        const first = gate();
        const finished: string[] = [];
        const queue = createSaveQueue<string>(async value => { await first.passed; finished.push(value); });
        void queue.push('a');
        void queue.push('b');
        const settled = queue.settle();
        first.open();
        await settled;
        expect(finished).toEqual(['a']);
        await queue.push('c');
        expect(finished).toEqual(['a', 'c']);
    });

    it('goes on after a save that threw', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { });
        const save = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValue(undefined);
        const queue = createSaveQueue<string>(save);
        await queue.push('a');
        await queue.push('b');
        expect(save).toHaveBeenLastCalledWith('b');
    });
});

describe('readWithRetry', () => {
    it('reads again on a new connection, and rejects when every try failed', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => { });
        const reconnect = vi.fn();
        const once = vi.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValue('data');
        await expect(readWithRetry(once, reconnect, [0, 0])).resolves.toBe('data');
        expect(reconnect).toHaveBeenCalledTimes(1);
        const never = vi.fn().mockRejectedValue(new Error('broken'));
        await expect(readWithRetry(never, reconnect, [0, 0])).rejects.toThrow('broken');
        expect(never).toHaveBeenCalledTimes(3);
    });
});
