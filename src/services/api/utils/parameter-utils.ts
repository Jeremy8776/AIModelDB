/**
 * Model size: the parameter count as text ("7B", "0.6B", "1.5T").
 *
 * Two sources, and neither is always right. The name says what the publisher calls the model.
 * The count Hugging Face works out from the files is exact for plain weights, but too low for
 * packed ones (4-bit files) and for repositories that hold only an adapter. So the count wins
 * unless the two are far apart, and then the name does.
 */

const SCALE = { t: 1e12, b: 1e9, m: 1e6 } as const;

/** "7b", "0.6B", "8x7b", "1T". Not "e4b", "s34b" or the "6b" in "0.6b": a size starts a word. */
const SIZE = /(?<![a-z0-9.])(?:(\d{1,2})x)?(\d{1,4}(?:\.\d{1,3})?)\s?(t|b|m)(?![a-z0-9])/gi;

/** "1M" after a model name is its context window ("Qwen2.5-7B-Instruct-1M"), not its size. */
const isContextSize = (value: number, unit: string, rest: string): boolean =>
    /^[-_ ]?(context|ctx|token)/i.test(rest) || (unit === 'm' && [1, 2, 10].includes(value));

/** The count as text, with at most three digits that matter. */
export function formatParameterCount(count: number): string | null {
    if (!Number.isFinite(count) || count < 1e4) return null;
    const [unit, scale] = count >= 9.995e11 ? ['T', 1e12] : count >= 9.995e8 ? ['B', 1e9] : ['M', 1e6];
    const value = count / (scale as number);
    return `${Number(value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2))}${unit}`;
}

interface NamedSize { count: number; text: string }

/** The first size in a name, written as the name has it. "8x7b" counts all eight parts. */
function sizeInText(text: string): NamedSize | null {
    for (const match of text.matchAll(SIZE)) {
        const [whole, parts, digits, unit] = match;
        const value = Number(digits);
        const rest = text.slice(match.index + whole.length);
        if (value > 0 && !isContextSize(value, unit.toLowerCase(), rest)) {
            const total = Number((value * Number(parts ?? 1)).toFixed(3));
            return { count: total * SCALE[unit.toLowerCase() as keyof typeof SCALE], text: `${total}${unit.toUpperCase()}` };
        }
    }
    return null;
}

/** A tag counts only when it is a size and nothing else. "dataset:SlimPajama-627B" is not. */
const SIZE_TAG = /^(\d{1,2}x)?\d{1,4}(\.\d{1,3})?[tbm]$/i;

function sizeFromNameTags(name?: string, tags?: string[]): NamedSize | null {
    const fromName = sizeInText(name || '');
    if (fromName !== null) return fromName;
    for (const tag of tags || []) if (SIZE_TAG.test(tag)) return sizeInText(tag);
    return null;
}

/**
 * Infer parameter count from model name/tags (e.g., "20b", "0.6b", "8x7b")
 */
export function inferParametersFromNameTags(name?: string, tags?: string[]): string | undefined {
    return sizeFromNameTags(name, tags)?.text;
}

export interface PublishedWeights {
    /** Count per number type, for example { BF16: 751632384 }. */
    parameters?: Record<string, number> | null;
    total?: number | null;
}

/** Packed files store several weights in one whole number, so their count is far too low. */
const isPacked = ({ parameters, total }: PublishedWeights): boolean => {
    const whole = Object.entries(parameters || {}).reduce((sum, [type, count]) => (/^(U|I)\d/.test(type) ? sum + count : sum), 0);
    return !!total && whole > total / 4;
};

/** How far apart the two may be. A name rounds ("0.6B" for 0.75 billion), but not by more than this. */
const FAR_APART = 1.5;

/** The size to store: the published count, unless it cannot be right. */
export function modelSize(name: string, tags: string[], weights?: PublishedWeights | null): string | null {
    const named = sizeFromNameTags(name, tags);
    const counted = weights?.total && !isPacked(weights) ? weights.total : null;
    if (counted === null) return named?.text ?? null;
    if (named && Math.max(named.count / counted, counted / named.count) > FAR_APART) return named.text;
    return formatParameterCount(counted);
}
