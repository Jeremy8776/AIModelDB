/**
 * Reads the database, and tries again on a new connection when that fails.
 *
 * A read that fails is not an empty database. The caller must not show or save an empty list
 * after this rejects, because that save would replace the records that could not be read.
 */
const RETRY_DELAYS_MS = [250, 1000];

export async function readWithRetry<T>(
    read: () => Promise<T>,
    reconnect: () => void,
    delaysMs: readonly number[] = RETRY_DELAYS_MS,
): Promise<T> {
    for (const delay of delaysMs) {
        try {
            return await read();
        } catch (error) {
            console.warn('[Persistence] Could not read the database, trying again:', error);
            reconnect();
            await new Promise(resolve => { setTimeout(resolve, delay); });
        }
    }
    return read();
}

export const readFailure = (error: unknown): string =>
    (error instanceof Error && error.message) || String(error) || 'Unknown error';
