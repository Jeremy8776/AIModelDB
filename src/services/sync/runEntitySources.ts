/**
 * Runs the sources of one MCP or Skills sync, a few at a time.
 *
 * Invariants:
 *  - Records reach `onRecords` in the order of the source list, whichever server answers first. The
 *    merge keeps the id and the name of the first record it sees, so the order decides which source
 *    names a server. The first source still at work passes its records straight on; the records of
 *    later ones wait until it is done.
 *  - Sources that search or list through the GitHub API (`usesGitHub`) run one after another, because
 *    they share one small limit. One that only asks it for a date need not wait.
 *  - A source that fails does not stop the others, and what it had delivered stays.
 *  - After a cancel no new source starts. What came in before it is still passed on.
 */
import type { EntitySource } from '../sources/entitySources';

export interface SourceSink<T> {
    add: (records: T[]) => void;
    /** Says what is missing when only part of the source could be read. */
    warn: (message: string) => void;
}

export interface SourceJob<T> {
    /** The key in the source catalogue. */
    key: string;
    usesGitHub?: boolean;
    /** Runs after the records of this source, and of every source before it, were passed on. */
    after?: () => void;
    run: (sink: SourceSink<T>) => Promise<void>;
}

export interface EntitySyncProgress {
    fetched: number;
    /** Sources that are done, and all sources of this sync. */
    current: number;
    total: number;
    /** The names of the sources at work. */
    source: string;
}

interface RunOptions<T> {
    jobs: SourceJob<T>[];
    catalog: EntitySource[];
    /** The user's switches. A source without one is on. */
    switches: Record<string, boolean>;
    signal: AbortSignal;
    onRecords: (records: T[]) => void;
    /** A source is done and all its records were passed on. */
    onSourceDone: () => void;
    onProgress: (progress: EntitySyncProgress) => void;
    atOnce?: number;
}

/** Returns "key: message" for everything that went wrong, in the order of the source list. */
export async function runEntitySources<T>({ jobs, catalog, switches, signal, onRecords, onSourceDone, onProgress, atOnce = 4 }: RunOptions<T>): Promise<string[]> {
    const labels = new Map(catalog.filter(source => source.status === 'available').map(source => [source.key, source.label]));
    const queue = jobs.filter(job => labels.has(job.key) && switches[job.key] !== false)
        .map(job => ({ job, waiting: [] as T[], problems: [] as string[], done: false }));
    type Entry = typeof queue[number];

    let front = 0;
    let fetched = 0;
    let gitHubBusy = false;
    const pending = [...queue];
    const active = new Set<Entry>();

    const report = () => onProgress({
        fetched, current: queue.filter(entry => entry.done).length, total: queue.length,
        source: queue.filter(entry => active.has(entry)).map(entry => labels.get(entry.job.key)).join(', '),
    });

    /** Passes on what waits at the front of the line, and moves the line up past finished sources. */
    const passOn = () => {
        for (; front < queue.length; front++) {
            const entry = queue[front];
            if (entry.waiting.length > 0) onRecords(entry.waiting.splice(0));
            if (!entry.done) return;
            onSourceDone();
            entry.job.after?.();
        }
    };

    const runOne = async (entry: Entry) => {
        active.add(entry);
        report();
        try {
            await entry.job.run({
                add: records => {
                    if (records.length === 0) return;
                    fetched += records.length;
                    entry.waiting.push(...records);
                    passOn();
                    report();
                },
                warn: message => entry.problems.push(`${entry.job.key}: ${message}`),
            });
        } catch (err) {
            if (!signal.aborted) {
                const message = err instanceof Error ? err.message : String(err);
                console.error(`[Sync] Source "${entry.job.key}" failed:`, message);
                entry.problems.push(`${entry.job.key}: ${message}`);
            }
        } finally {
            active.delete(entry);
            entry.done = true;
            passOn();
            report();
        }
    };

    /** When only GitHub sources are left and one is at work, its worker takes the rest. */
    const worker = async () => {
        while (!signal.aborted) {
            const index = pending.findIndex(entry => !(entry.job.usesGitHub && gitHubBusy));
            if (index === -1) return;
            const [entry] = pending.splice(index, 1);
            if (entry.job.usesGitHub) gitHubBusy = true;
            await runOne(entry);
            if (entry.job.usesGitHub) gitHubBusy = false;
        }
    };
    await Promise.all(Array.from({ length: atOnce }, worker));
    // After a cancel, sources that never started still stand in the line.
    pending.forEach(entry => { entry.done = true; entry.job.after = undefined; });
    passOn();
    return queue.flatMap(entry => entry.problems);
}
