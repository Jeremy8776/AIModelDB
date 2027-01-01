/**
 * When a model stops working, per host. One host can switch a model off months before another,
 * so a date always carries the name of the host that gave it.
 */
import type { Model } from '../types';

export type Retirement = NonNullable<Model['retirements']>[number];

const DAY = 86_400_000;
/** A date further away than this is not worth a warning in the table. */
export const RETIRING_SOON_DAYS = 90;

const today = (now: Date): string => now.toISOString().slice(0, 10);

/** The first host to switch the model off. Null when no host gave a date. */
export function nextRetirement(model: Pick<Model, 'retirements'>): Retirement | null {
    const dated = (model.retirements ?? []).filter(entry => entry.date);
    return dated.sort((a, b) => a.date!.localeCompare(b.date!))[0] ?? null;
}

export const isRetired = (entry: Retirement, now = new Date()): boolean => !!entry.date && entry.date <= today(now);

export function retiresSoon(entry: Retirement, now = new Date()): boolean {
    return !!entry.date && entry.date <= today(new Date(now.getTime() + RETIRING_SOON_DAYS * DAY));
}

/**
 * The host that answers now replaces its own old entry. An entry without a date says
 * "this host gives no date any more" and removes the old one.
 */
export function mergeRetirements(existing: Model['retirements'], incoming: Model['retirements']): Model['retirements'] {
    const byHost = new Map((existing ?? []).map(entry => [entry.host, entry]));
    for (const entry of incoming ?? []) byHost.set(entry.host, entry);
    const dated = [...byHost.values()].filter(entry => entry.date);
    return dated.length > 0 ? dated : undefined;
}
