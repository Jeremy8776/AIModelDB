/**
 * Shared store for agent review state: pending changes (review mode and agent
 * flags) and each record's last validation.
 *
 * The MCP bridge writes to it, the review pop-up, Settings > Agent Access and
 * review_change (agentReviewTool.ts) read it, so it is a small external store (useSyncExternalStore) rather
 * than React state owned by one component. Both lists persist in IndexedDB
 * through entityStorage, under their own keys.
 *
 * Invariants:
 * - Approving or answering a flag goes through the applier the bridge
 *   registers, which holds the live data. With no applier (bridge not mounted)
 *   the change stays pending.
 * - Only the latest validation per record is kept.
 * - MAX_PENDING bounds the queue so a runaway agent cannot fill the disk.
 */
import { useSyncExternalStore } from 'react';
import { loadEntityList, saveEntityList } from '../storage/entityStorage';
import type { PendingChange } from './agentReview';
import type { ValidationEntry } from './agentValidation';

const PENDING_KEY = 'aiModelDB_agentReview';
const VALIDATIONS_KEY = 'aiModelDB_agentValidations';
export const MAX_PENDING = 500;

export interface ReviewState {
    loaded: boolean;
    pending: PendingChange[];
    validations: ReadonlyMap<string, ValidationEntry>;
}

export interface ReviewApplier {
    /** Applies an approved edit. Throws a readable error if it can no longer apply. */
    approve: (change: PendingChange) => Promise<void>;
    /** Answers a flag: keep the record or remove it. */
    resolveFlag: (change: PendingChange, keep: boolean) => Promise<void>;
}

let state: ReviewState = { loaded: false, pending: [], validations: new Map() };
const listeners = new Set<() => void>();
let applier: ReviewApplier | null = null;
let loading: Promise<void> | null = null;
/** Ids of the pending changes that came from storage at startup (not new arrivals). */
let storedIds: ReadonlySet<string> = new Set();

function emit(next: ReviewState) {
    state = next;
    listeners.forEach(listener => listener());
}

function persist() {
    // Before the stored queue is read, saving would overwrite it with only the
    // new items; save once the load has merged both.
    if (!state.loaded) {
        if (loading) void loading.then(persist);
        return;
    }
    void saveEntityList(PENDING_KEY, state.pending).catch(error => console.error('[MCP] Could not save the review queue:', error));
    void saveEntityList(VALIDATIONS_KEY, [...state.validations.values()]).catch(error => console.error('[MCP] Could not save validations:', error));
}

const isPending = (value: unknown): value is PendingChange =>
    !!value && typeof value === 'object' && typeof (value as PendingChange).id === 'string'
    && typeof (value as PendingChange).recordId === 'string' && ((value as PendingChange).type === 'edit' || (value as PendingChange).type === 'flag');

const isValidation = (value: unknown): value is ValidationEntry =>
    !!value && typeof value === 'object' && typeof (value as ValidationEntry).key === 'string' && typeof (value as ValidationEntry).at === 'string';

export function loadReviewStore(): Promise<void> {
    if (loading) return loading;
    loading = (async () => {
        let pending: unknown[] = [];
        let validations: unknown[] = [];
        try { pending = (await loadEntityList(PENDING_KEY)) ?? []; } catch { /* IndexedDB unavailable: start empty */ }
        try { validations = (await loadEntityList(VALIDATIONS_KEY)) ?? []; } catch { /* same */ }
        storedIds = new Set(pending.filter(isPending).map(change => change.id));
        emit({
            loaded: true,
            // Anything added before the load finished stays, after the stored items.
            pending: [...pending.filter(isPending), ...state.pending].slice(-MAX_PENDING),
            validations: new Map([...validations.filter(isValidation).map(v => [v.key, v] as const), ...state.validations]),
        });
    })();
    return loading;
}

export function getReviewState(): ReviewState {
    return state;
}

/** Ids loaded from storage at startup; every other pending id arrived while the app ran. */
export function getStoredPendingIds(): ReadonlySet<string> {
    return storedIds;
}

export function subscribeReview(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useReviewState(): ReviewState {
    return useSyncExternalStore(subscribeReview, getReviewState);
}

export function setReviewApplier(next: ReviewApplier | null) {
    applier = next;
}

export function addPending(change: PendingChange) {
    if (state.pending.length >= MAX_PENDING) {
        throw new Error(`The review queue is full (${MAX_PENDING} changes). Ask the user to review it in AI Model DB.`);
    }
    emit({ ...state, pending: [...state.pending, change] });
    persist();
}

export function recordValidation(entry: ValidationEntry) {
    const validations = new Map(state.validations);
    validations.set(entry.key, entry);
    emit({ ...state, validations });
    persist();
}

function drop(id: string) {
    emit({ ...state, pending: state.pending.filter(change => change.id !== id) });
    persist();
}

function markFlagResolved(change: PendingChange) {
    const key = `${change.kind}:${change.recordId}`;
    const entry = state.validations.get(key);
    if (entry && entry.verdict === 'flagged' && !entry.resolved) {
        const validations = new Map(state.validations);
        validations.set(key, { ...entry, resolved: true });
        emit({ ...state, validations });
    }
}

function find(id: string): PendingChange {
    const change = state.pending.find(c => c.id === id);
    if (!change) throw new Error('This change is no longer pending.');
    return change;
}

function requireApplier(): ReviewApplier {
    if (!applier) throw new Error('The database is not ready yet. Try again in a moment.');
    return applier;
}

export async function approveChange(id: string) {
    const change = find(id);
    await requireApplier().approve(change);
    drop(id);
}

export function rejectChange(id: string) {
    find(id);
    drop(id);
}

export async function resolveFlag(id: string, keep: boolean) {
    const change = find(id);
    await requireApplier().resolveFlag(change, keep);
    markFlagResolved(change);
    drop(id);
}

/** Test hook: back to an empty, unloaded store. */
export function resetReviewStoreForTests() {
    state = { loaded: false, pending: [], validations: new Map() };
    applier = null;
    loading = null;
    storedIds = new Set();
    listeners.clear();
}
