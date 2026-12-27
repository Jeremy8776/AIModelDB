/**
 * The one running Models sync, if any.
 *
 * Module state rather than a hook ref, because the sync is started in one hook
 * (useSyncOperations) and cancelled from another (useGlobalSync), and the "r"
 * shortcut can ask for a second sync before React has re-rendered. Two syncs at
 * once would merge into the same database and race on the source cursors.
 */
let active: AbortController | null = null;

/** Claims the session. Returns null when a sync is already running. */
export function beginModelSync(): AbortController | null {
    if (active) return null;
    active = new AbortController();
    return active;
}

export function endModelSync(session: AbortController): void {
    if (active === session) active = null;
}

/** Asks the running sync to stop. Does nothing when there is none. */
export function cancelModelSync(): void {
    active?.abort();
}

/** Resolves with the task, or rejects with an AbortError as soon as the signal fires. */
export function raceAbort<T>(task: Promise<T>, signal?: AbortSignal): Promise<T> {
    if (!signal) return task;
    return new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(new DOMException('Sync operation was cancelled', 'AbortError'));
        if (signal.aborted) {
            task.catch(() => undefined); // nobody waits for it any more
            onAbort();
            return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
        task.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
    });
}
