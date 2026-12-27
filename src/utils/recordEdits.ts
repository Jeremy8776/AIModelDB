/**
 * Direct edits to a stored list by the user: put records back, and save the
 * model editor. Neither runs the sync merge over the whole list, so records the
 * user keeps apart stay apart.
 */
import type { Model } from '../types';

/**
 * Adds records by id. When the id is already there (a sync brought it back in
 * the meantime), `combine` joins the two; the user's record comes first.
 */
export function insertById<T extends { id: string }>(list: T[], records: T[], combine: (record: T, stored: T) => T): T[] {
    if (records.length === 0) return list;
    const next = [...list];
    const positions = new Map(list.map((record, index) => [record.id, index]));
    for (const record of records) {
        const index = positions.get(record.id);
        if (index === undefined) {
            positions.set(record.id, next.length);
            next.push(record);
        } else {
            next[index] = combine(record, next[index]);
        }
    }
    return next;
}

const sameValue = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * The current record with only the fields the user changed in the editor.
 * `opened` is the copy the editor started from. A sync or an agent may have
 * updated the record since, and those changes must survive the save.
 */
export function applyModelEdit(current: Model, opened: Model, edited: Model): Model {
    const changes: Partial<Model> = {};
    for (const key of new Set([...Object.keys(opened), ...Object.keys(edited)]) as Set<keyof Model>) {
        if (key === 'id' || key === 'editedFields' || sameValue(opened[key], edited[key])) continue;
        Object.assign(changes, { [key]: edited[key] });
    }
    const editedFields = Array.from(new Set([...(current.editedFields || []), ...(edited.editedFields || [])]));
    return { ...current, ...changes, ...(editedFields.length > 0 ? { editedFields } : {}) };
}
