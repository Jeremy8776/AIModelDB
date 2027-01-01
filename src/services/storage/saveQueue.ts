/**
 * Runs saves one at a time.
 *
 * Each model save writes only what changed since the last finished save. Two saves at once
 * compared themselves with the same old list, so a record added by the first and removed by
 * the second could stay on disk and come back at the next start.
 *
 * While a save runs only the newest value waits: the ones between are already out of date.
 */
export interface SaveQueue<T> {
    /** Saves the value after the running save. Resolves when nothing is left to save. */
    push: (value: T) => Promise<void>;
    /** Forgets what is waiting, and resolves when the running save has finished. */
    settle: () => Promise<void>;
}

/** `save` reports its own failures: a save that throws does not stop the next one. */
export function createSaveQueue<T>(save: (value: T) => Promise<void>): SaveQueue<T> {
    let waiting: { value: T } | null = null;
    let running: Promise<void> | null = null;

    const run = async () => {
        while (waiting) {
            const { value } = waiting;
            waiting = null;
            try {
                await save(value);
            } catch (error) {
                console.error('[Persistence] A save failed:', error);
            }
        }
        running = null;
    };

    return {
        push: (value) => {
            waiting = { value };
            running ??= run();
            return running;
        },
        settle: () => {
            waiting = null;
            return running ?? Promise.resolve();
        },
    };
}
