/**
 * How a source reports what happened, in one place.
 *
 * - Nothing because of an error: throw, so the sync names the source as failed.
 * - Part of the data: return it with `warnings`, so the sync shows what is missing.
 * - The app's own limit, reached on every sync: a log line. The source's description in
 *   Settings gives the number. It is not a problem, and a retry does not change it.
 * - No key: a quiet skip with a log line. That is a setting, not a failure.
 */

import type { Model } from '../../../types';
import type { SyncResult } from '../../sync/SyncTypes';
import { isModelComplete } from '../filtering/completeness-checker';
import { isAbortError } from './source-http';

export function toSyncResult(models: Model[], warnings: string[] = []): SyncResult {
    return {
        complete: models.filter(isModelComplete),
        flagged: models.filter(m => !isModelComplete(m)),
        ...(warnings.length ? { warnings } : {}),
    };
}

export function skipWithoutKey(source: string): SyncResult {
    console.log(`[${source}] Skipping fetch: no API key provided`);
    return { complete: [], flagged: [] };
}

/** The list inside a response. A different shape means the API changed, which must not pass as "no models". */
export function requireList<T>(value: unknown, source: string): T[] {
    if (!Array.isArray(value)) throw new Error(`${source} answered in a format this app does not know.`);
    return value as T[];
}

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export interface PartialFetch {
    /** Runs one request of several. Returns undefined when it failed. Cancelling still throws. */
    attempt<T>(run: () => Promise<T>): Promise<T | undefined>;
    /**
     * Maps every row, and leaves out the ones the mapper cannot read (it throws, or gives null).
     * For lists written by hand, where one odd entry must not cost the whole source.
     */
    mapEach<Row, T>(rows: Row[], map: (row: Row) => T | null): T[];
    /** Notes something that is missing for another reason, such as a page cap. */
    note(message: string): void;
    /** Logs that the list goes on past the app's own limit. Not a warning, see the top of this file. */
    limit(message: string): void;
    readonly failed: number;
    /**
     * Call once at the end. Throws the first error when the source got nothing, otherwise
     * returns the warnings to pass on.
     */
    finish(obtained: number): string[];
}

/** Bookkeeping for a source that needs several requests, where some may fail. `log` is the sync's own log, when it has one. */
export function trackParts(log: (message: string) => void = message => console.info(`[Sync] ${message}`)): PartialFetch {
    let attempts = 0;
    let failed = 0;
    let unreadable = 0;
    let firstError: unknown;
    const notes: string[] = [];
    return {
        get failed() { return failed; },
        async attempt(run) {
            attempts++;
            try {
                return await run();
            } catch (err) {
                if (isAbortError(err)) throw err;
                if (failed++ === 0) firstError = err;
                return undefined;
            }
        },
        mapEach(rows, map) {
            return rows.flatMap(row => {
                try {
                    const mapped = map(row);
                    return mapped === null ? [] : [mapped];
                } catch {
                    unreadable++;
                    return [];
                }
            });
        },
        note: (message) => { notes.push(message); },
        limit: (message) => { log(message); },
        finish(obtained) {
            if (failed > 0 && obtained === 0) throw firstError;
            if (unreadable > 0 && obtained === 0) throw new Error('No entry in the list could be read. Its format may have changed.');
            return [
                ...(failed > 0 ? [`${failed} of ${attempts} requests failed, so some records are missing. ${messageOf(firstError)}`] : []),
                ...(unreadable > 0 ? [`${unreadable} ${unreadable === 1 ? 'entry' : 'entries'} could not be read and ${unreadable === 1 ? 'was' : 'were'} left out.`] : []),
                ...notes,
            ];
        },
    };
}
