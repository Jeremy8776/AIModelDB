/**
 * When each record first came in, and when a source last sent it. Kept beside the three lists
 * and not on the records, so a sync does not rewrite thousands of unchanged records.
 *
 * Invariants:
 *  - "New" means that a sync brought it. Records that are there when a sync starts (old ones,
 *    imports, records added by hand) have an empty first date: the baseline.
 *  - The first sync of a list is the baseline too, or the whole database would be new.
 *  - A record is looked up by every id it stands for, so a merge does not make it new.
 *  - It is written once per sync. Losing it costs dates, never records.
 */
import { useSyncExternalStore } from 'react';
import type { EntityType, Model, Pricing } from '../types';
import { mainApiPrice } from '../utils/priceFormat';
import { knownIds, type MergeableRecord } from '../utils/recordIds';
import { nextRetirement, type Retirement } from '../utils/retirement';
import { loadEntityList, saveEntityList } from './storage/entityStorage';

const KEY = 'aiModelDB_recordHistory';
const DAY = 86_400_000;
const CHANGES_KEPT_DAYS = 90;
const KINDS: EntityType[] = ['models', 'mcp', 'skills'];

interface Dates {
    /** Empty for the baseline. */
    first: string;
    confirmed?: string;
}

/** A price or a retirement date of a favourite that a sync changed. */
export interface FavouriteChange {
    id: string;
    name: string;
    at: string;
    price?: { from: Pricing; to: Pricing };
    retirement?: { from: Retirement | null; to: Retirement | null };
}

interface HistoryState {
    dates: Record<EntityType, Map<string, Dates>>;
    changes: FavouriteChange[];
    /** When the last sync ended that brought something in, or that ran to its end with at least one answer. */
    lastSync: string | null;
}

export type Lists = Record<EntityType, MergeableRecord[]>;

const empty = (): HistoryState => ({ dates: { models: new Map(), mcp: new Map(), skills: new Map() }, changes: [], lastSync: null });

let state = empty();
let confirmed: Record<EntityType, Set<string>> = { models: new Set(), mcp: new Set(), skills: new Set() };
let before: { lists: Lists; favourites: Model[] } | null = null;
let cancelled = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(next: HistoryState) {
    state = next;
    listeners.forEach(listener => listener());
}

type StoredRow =
    | { type: 'dates'; kind: EntityType; rows: [string, string, string?][] }
    | { type: 'changes'; changes: FavouriteChange[]; lastSync: string | null };

function read(stored: unknown[]): HistoryState {
    const next = empty();
    for (const row of stored as StoredRow[]) {
        if (row?.type === 'dates' && KINDS.includes(row.kind) && Array.isArray(row.rows)) {
            for (const [id, first, seen] of row.rows) next.dates[row.kind].set(id, { first: first ?? '', confirmed: seen || undefined });
        } else if (row?.type === 'changes') {
            next.changes = Array.isArray(row.changes) ? row.changes : [];
            next.lastSync = row.lastSync ?? null;
        }
    }
    return next;
}

export function loadRecordHistory(): Promise<void> {
    loading ??= loadEntityList(KEY)
        .then(stored => { if (stored) emit(read(stored)); })
        .catch(error => console.error('[History] Could not read the dates of the records:', error));
    return loading;
}

function save() {
    const rows: StoredRow[] = [
        ...KINDS.map(kind => ({ type: 'dates' as const, kind, rows: [...state.dates[kind]].map(([id, d]): [string, string, string?] => [id, d.first, d.confirmed]) })),
        { type: 'changes', changes: state.changes, lastSync: state.lastSync },
    ];
    void saveEntityList(KEY, rows).catch(error => console.error('[History] Could not save the dates of the records:', error));
}

/** The earliest entry of a merged record wins, and the baseline is earlier than any date. */
function datesOf(dates: Map<string, Dates>, record: MergeableRecord): Dates | undefined {
    let found: Dates | undefined;
    for (const id of knownIds(record)) {
        const entry = dates.get(id);
        if (!entry) continue;
        found = {
            first: found && found.first < entry.first ? found.first : entry.first,
            confirmed: [found?.confirmed, entry.confirmed].filter(Boolean).sort().pop(),
        };
    }
    return found;
}

/** A source sent these records. They count when the running sync ends. */
export function noteConfirmed(kind: EntityType, records: MergeableRecord[]): void {
    for (const record of records) confirmed[kind].add(record.id);
}

const clearConfirmed = () => { confirmed = { models: new Set(), mcp: new Set(), skills: new Set() }; };

/** The user stopped the running sync. */
export function noteCancelled(): void {
    cancelled = true;
}

export function beginHistory(lists: Lists): void {
    clearConfirmed();
    cancelled = false;
    before = { lists, favourites: (lists.models as Model[]).filter(model => model.isFavorite) };
}

const samePrice = (a: Pricing, b: Pricing) =>
    (['input', 'output', 'flat', 'unit', 'currency'] as const).every(key => (a[key] ?? null) === (b[key] ?? null));

export function favouriteChanges(old: Model[], current: Model[], at: string): FavouriteChange[] {
    const byId = new Map(current.flatMap(model => knownIds(model).map(id => [id, model] as const)));
    return old.flatMap(previous => {
        const model = byId.get(previous.id);
        if (!model) return [];
        const [from, to] = [mainApiPrice(previous), mainApiPrice(model)];
        const [stoppedBefore, stopsNow] = [nextRetirement(previous), nextRetirement(model)];
        const change: FavouriteChange = { id: model.id, name: model.name, at };
        if (from && to && !samePrice(from, to)) change.price = { from, to };
        if ((stoppedBefore?.date ?? null) !== (stopsNow?.date ?? null)) change.retirement = { from: stoppedBefore, to: stopsNow };
        return change.price || change.retirement ? [change] : [];
    });
}

/** The sync is over and its records are in the lists. */
export async function endHistory(lists: Lists, now = new Date()): Promise<void> {
    await loadRecordHistory();
    const started = before;
    if (!started) return;
    before = null;
    const at = now.toISOString();
    const dates = empty().dates;
    let hasNew = false;
    for (const kind of KINDS) {
        const old = state.dates[kind];
        const there = new Set(started.lists[kind].flatMap(knownIds));
        for (const record of lists[kind]) {
            const ids = knownIds(record);
            const known = datesOf(old, record);
            const isBaseline = there.size === 0 || ids.some(id => there.has(id));
            const isNew = !known && !isBaseline;
            hasNew ||= isNew;
            dates[kind].set(record.id, {
                first: known ? known.first : isNew ? at : '',
                confirmed: ids.some(id => confirmed[kind].has(id)) ? at : known?.confirmed,
            });
        }
    }
    const answered = KINDS.some(kind => confirmed[kind].size > 0);
    clearConfirmed();
    const oldest = new Date(now.getTime() - CHANGES_KEPT_DAYS * DAY).toISOString();
    emit({
        dates,
        changes: [...favouriteChanges(started.favourites, lists.models as Model[], at), ...state.changes.filter(change => change.at >= oldest)],
        // Otherwise a cancelled or refused sync would empty "In the last sync".
        lastSync: hasNew || (answered && !cancelled) ? at : state.lastSync,
    });
    save();
}

/** "Delete database" also deletes what is known about the records. */
export function clearRecordHistory(): void {
    before = null;
    clearConfirmed();
    emit(empty());
    save();
}

export type NewSince = 'sync' | '7d' | '30d';

export function isNewSince(history: HistoryState, kind: EntityType, record: MergeableRecord, since: NewSince, now = new Date()): boolean {
    const first = datesOf(history.dates[kind], record)?.first;
    if (!first) return false;
    if (since === 'sync') return first === history.lastSync;
    return first >= new Date(now.getTime() - (since === '7d' ? 7 : 30) * DAY).toISOString();
}

export const lastConfirmed = (history: HistoryState, kind: EntityType, record: MergeableRecord): string | null =>
    datesOf(history.dates[kind], record)?.confirmed ?? null;

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

export const recordHistory = (): HistoryState => state;
export const useRecordHistory = (): HistoryState => useSyncExternalStore(subscribe, recordHistory);
