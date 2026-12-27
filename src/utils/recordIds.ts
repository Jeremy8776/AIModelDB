/**
 * Which ids a stored record answers to.
 *
 * A merged record keeps one id (its anchor) but stands for several source
 * records, each with its own id. `mergedIds` remembers the others, so that:
 *  - the next sync finds the merged record again by id, not by a guess on
 *    name or URL;
 *  - deleting it puts every one of its ids on the ignore list, so it does not
 *    come back from its second source;
 *  - two records of one source are never joined because they share a URL
 *    (every Claude model once pointed at the same docs page).
 *
 * Invariants:
 *  - `mergedIds` is written only by a merge and is optional: records saved by
 *    older versions do not have it.
 *  - It is never taken from outside. The schemas for fetched and imported
 *    records drop it, so a source cannot claim another record's id.
 */

/** Any record that can take part in a merge. */
export interface MergeableRecord {
    id: string;
    source?: string | null;
}

interface WithMergedIds extends MergeableRecord {
    mergedIds?: unknown;
}

const uniqueIds = (ids: unknown[]): string[] =>
    Array.from(new Set(ids.filter((id): id is string => typeof id === 'string' && id !== '')));

/** The record's own id first, then the ids merged into it. */
export function knownIds(record: MergeableRecord): string[] {
    const merged = (record as WithMergedIds).mergedIds;
    return uniqueIds([record.id, ...(Array.isArray(merged) ? merged : [])]);
}

/** Value for `mergedIds` after `incoming` was merged into `existing`; undefined when there is nothing to remember. */
export function combineMergedIds(existing: MergeableRecord, incoming: MergeableRecord): string[] | undefined {
    const others = uniqueIds([...knownIds(existing), ...knownIds(incoming)]).filter(id => id !== existing.id);
    return others.length > 0 ? others : undefined;
}

/** A copy of `merged` that carries the ids of both records. */
export function withMergedIds<T extends MergeableRecord>(merged: T, existing: MergeableRecord, incoming: MergeableRecord): T {
    const mergedIds = combineMergedIds(existing, incoming);
    return mergedIds ? { ...merged, mergedIds } : merged;
}

/** "openrouter:meta/llama" -> "openrouter". Empty for ids that do not name their source. */
const idNamespace = (id: string): string => /^([a-z0-9_-]+):|^(aa)-/i.exec(id)?.slice(1).find(Boolean)?.toLowerCase() ?? '';

/**
 * True when `existing` already stands for a different record of one of
 * `incoming`'s sources. An equal URL is then a shared page, not identity.
 *
 * It is certain when every credited source is accounted for by an id. Records
 * merged by an older version lost that information; for those the id prefix
 * decides, and with no prefix the answer is false (the old behaviour).
 */
export function isAnotherRecordOfSameSource<T extends MergeableRecord>(
    existing: T,
    incoming: T,
    sourcesOf: (record: T) => string[]
): boolean {
    const existingIds = knownIds(existing).map(id => id.toLowerCase());
    const incomingIds = knownIds(incoming).map(id => id.toLowerCase());
    if (existingIds.length === 0 || incomingIds.length === 0) return false;
    if (incomingIds.some(id => existingIds.includes(id))) return false;

    const existingSources = sourcesOf(existing);
    const incomingSources = sourcesOf(incoming);
    if (!incomingSources.some(source => existingSources.includes(source))) return false;
    if (existingIds.length >= existingSources.length && incomingIds.length >= incomingSources.length) return true;

    const namespaces = new Set(existingIds.map(idNamespace).filter(Boolean));
    return incomingIds.some(id => namespaces.has(idNamespace(id)));
}
