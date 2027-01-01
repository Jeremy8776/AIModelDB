/**
 * The record a get_* tool returns. The stored record holds bookkeeping of the app and the raw
 * answers of every source, which cost an agent thousands of tokens and answer nothing.
 *
 * Invariant: nothing disappears in silence. A shortened list is counted in `shortened`, and
 * full: true returns the record as stored.
 */
const BOOKKEEPING = new Set(['source_stats', 'analytics', 'editedFields', 'mergedIds', '_meta', 'flaggedImageUrls']);
const MAX_ITEMS = 25;

const isEmpty = (value: unknown): boolean =>
    value === null || value === undefined || value === ''
    || (Array.isArray(value) ? value.length === 0 : typeof value === 'object' && Object.keys(value).length === 0);

function withoutEmpty(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(withoutEmpty).filter(item => !isEmpty(item));
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withoutEmpty(item)] as const).filter(([, item]) => !isEmpty(item)));
}

export function agentRecord(record: { id: string; name: string }, extra: Record<string, unknown>, full: boolean): Record<string, unknown> {
    if (full) return { ...record, ...extra };
    const shortened: Record<string, number> = {};
    const kept = Object.entries(withoutEmpty(record) as Record<string, unknown>).filter(([key]) => !BOOKKEEPING.has(key)).map(([key, value]) => {
        if (!Array.isArray(value) || value.length <= MAX_ITEMS) return [key, value];
        shortened[key] = value.length;
        return [key, value.slice(0, MAX_ITEMS)];
    });
    return {
        ...Object.fromEntries(kept), id: record.id, name: record.name, ...extra,
        ...(Object.keys(shortened).length > 0 ? { shortened, note: `Lists in "shortened" show the first ${MAX_ITEMS} of that many. Pass full: true for everything.` } : {}),
    };
}
