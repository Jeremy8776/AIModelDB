/**
 * Numbers read from the text fields of a model, and from what the user types.
 *
 * Invariant: null means "not known". A caller must leave such a model out of a
 * filter on that number, and never treat it as zero.
 */
import type { Model } from '../types';

const SIZE_UNITS: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 };

// The size with its unit, else the first number on its own.
const SIZE_WITH_UNIT = /(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(thousand|million|billion|trillion|bn|[kmbt])(?![a-z])/;
const PLAIN_NUMBER = /(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)/;

/** "70B" -> 70e9, "8x7B" -> 56e9 (8 experts of 7B), "1.5T" -> 1.5e12. Null when no size is given. */
export function parseParameterCount(raw?: string | null): number | null {
    const text = String(raw ?? '').toLowerCase().replace(/(\d),(?=\d{3})/g, '$1');
    const match = SIZE_WITH_UNIT.exec(text) ?? PLAIN_NUMBER.exec(text);
    return match ? Number(match[1] ?? 1) * Number(match[2]) * (SIZE_UNITS[match[3]] ?? 1) : null;
}

/** "128K" -> 128000, "1M" -> 1e6, "1,048,576" -> 1048576. Null when there is no number, or it is zero. */
export function parseContextTokens(raw?: string | null): number | null {
    return parseParameterCount(raw) || null;
}

export const contextTokens = (model: Pick<Model, 'context_window'>): number | null => parseContextTokens(model.context_window);
export const parameterCount = (model: Pick<Model, 'parameters'>): number | null => parseParameterCount(model.parameters) || null;

/** 1048576 -> "1M", 131072 -> "131K", 7.5e9 -> "7.5B". */
export function shortCount(value: number): string {
    for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const) {
        if (value < size * 0.9995) continue;
        const scaled = value / size;
        return `${scaled >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10}${unit}`;
    }
    return String(Math.round(value));
}

export interface NumberTest {
    op: '>' | '>=' | '<' | '<=' | '=';
    value: number;
}

/** What the user types after "downloads:" and the like: ">1m", "<=32b", "1,000", "200k". Null when it is not a number. */
export function parseNumberTest(text: string, defaultOp: NumberTest['op']): NumberTest | null {
    const match = /^(>=|<=|>|<|=)?\$?(\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)([kmbt])?$/i.exec(text.trim());
    if (!match) return null;
    const value = Number(match[2].replace(/,/g, '')) * (SIZE_UNITS[(match[3] ?? '').toLowerCase()] ?? 1);
    return { op: (match[1] as NumberTest['op']) ?? defaultOp, value };
}

export function passesNumber(actual: number | null, { op, value }: NumberTest): boolean {
    if (actual === null) return false;
    switch (op) {
        case '>': return actual > value;
        case '<': return actual < value;
        case '<=': return actual <= value;
        case '=': return actual === value;
        default: return actual >= value;
    }
}
