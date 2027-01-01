/**
 * Judges the result of one source against its last good run. Pure, for check-sources.mjs.
 *
 * A source is red when it failed, lost more than 30% of its records, or has a field that is now
 * empty on every row and was not before.
 */

const MAX_DROP = 0.3;

const isEmpty = (value) =>
    value === null || value === undefined || value === '' || value === 0 || typeof value === 'boolean'
    || (typeof value === 'object' && Object.values(value).every(isEmpty));

/** The fields that hold something on at least one record. An unknown licence counts as nothing. */
export function filledFields(records) {
    const filled = new Set();
    for (const record of records) {
        for (const [field, value] of Object.entries(record)) {
            if (field.startsWith('_') || filled.has(field)) continue;
            if (field === 'license' ? value?.name && value.name !== 'Unknown' : !isEmpty(value)) filled.add(field);
        }
    }
    return [...filled].sort();
}

/**
 * @param {{ error?: string, count: number, fields: string[] }} now
 * @param {{ count: number, fields: string[] } | undefined} before
 * @param {{ varies?: boolean }} options  varies: the count changes from run to run, so only zero is red.
 * @returns {string[]} what is wrong
 */
export function problemsOf(now, before, { varies = false } = {}) {
    if (now.error) return [now.error];
    if (now.count === 0) return ['no records'];
    if (!before) return [];
    const problems = [];
    if (!varies && now.count < before.count * (1 - MAX_DROP)) problems.push(`${now.count} records, was ${before.count}`);
    const lost = before.fields.filter((field) => !now.fields.includes(field));
    if (lost.length > 0) problems.push(`now empty on every record: ${lost.join(', ')}`);
    return problems;
}
