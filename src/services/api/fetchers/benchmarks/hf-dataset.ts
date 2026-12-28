/** Reads rows from the Hugging Face dataset viewer (datasets-server, public, 100 rows a page). */
import { fetchSourceJson, withRateLimitRetry, withStallRetry } from '../../utils/source-http';
import { PartialFetch, requireList } from '../../utils/source-result';

const HOST = 'datasets-server.huggingface.co';
const PAGE = 100;
/** Requests at a time. A page takes over a second, and the largest table has 46. */
const BATCH = 5;

interface RowsResponse<T> {
    rows?: { row: T }[];
    num_rows_total?: number;
}

/** `where` is a filter in the viewer's SQL form. It must be a fixed text, never user input. */
export async function readDatasetRows<T>(
    dataset: { dataset: string; config: string; split: string; where?: string },
    parts: PartialFetch,
    signal?: AbortSignal
): Promise<T[]> {
    const { where } = dataset;
    const readPage = (offset: number) => {
        const params = new URLSearchParams({ ...dataset, offset: String(offset), length: String(PAGE) });
        const url = `https://${HOST}/${where ? 'filter' : 'rows'}?${params}`;
        // A page takes up to seven seconds, but now and then the viewer never answers one.
        return parts.attempt(() => withRateLimitRetry(() => withStallRetry(
            attemptSignal => fetchSourceJson<RowsResponse<T>>(url, { signal: attemptSignal }), HOST, signal), signal));
    };
    const rowsOf = (page: RowsResponse<T>): T[] =>
        requireList<{ row: T }>(page.rows, 'The Hugging Face dataset viewer').map(entry => entry?.row).filter(Boolean);

    const first = await readPage(0);
    if (!first) return [];
    const rows = rowsOf(first);
    const offsets: number[] = [];
    for (let offset = PAGE; offset < (first.num_rows_total ?? 0); offset += PAGE) offsets.push(offset);
    for (let i = 0; i < offsets.length; i += BATCH) {
        const pages = await Promise.all(offsets.slice(i, i + BATCH).map(readPage));
        pages.forEach(page => { if (page) rows.push(...rowsOf(page)); });
    }
    return rows;
}
