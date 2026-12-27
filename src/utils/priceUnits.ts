/**
 * Reads the unit of a price entry. The unit decides the scale; the size of the
 * amount never does.
 *
 * Decision on the bare unit "tokens" (and on a missing unit): it means per 1M
 * tokens. What the app stores today:
 *  - Fetchers (OpenRouter, the OpenAI-compatible hosts, Artificial Analysis)
 *    write "1M tokens" with a per-1M amount.
 *  - AI discovery (provider-calls.ts) writes "tokens" with the amount the model
 *    returned, and its prompt (constants/prompts.ts) asks for "input/output per
 *    million tokens". The web scraper falls back to the same word.
 *  - Agents are told to send "1M tokens" (electron/mcp/tools.js).
 *  - The importer keeps the words of the file, so "$0.002 per token" arrives as
 *    "token". Singular "token", or "per token", is therefore the only spelling
 *    that means one single token.
 */

export type PriceUnit =
    /** `perMillion` turns the stored amount into a per-1M-token amount. */
    | { kind: 'token'; perMillion: number }
    | { kind: 'subscription'; period: 'month' | 'year' | null }
    /** Priced by something else (image, request, minute). `label` is that thing. */
    | { kind: 'usage'; label: string }
    /** A one-off or unknown basis, for example "License". */
    | { kind: 'other'; label: string };

const MILLION = 1_000_000;
const MULTIPLIERS: Record<string, number> = { k: 1_000, thousand: 1_000, m: MILLION, mm: MILLION, million: MILLION, b: 1_000_000_000, billion: 1_000_000_000 };

const SCALE = '(thousand|million|billion|mm|[kmb])(?=tok|[^a-z]|$)';
const NUMBER_WITH_SCALE = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:${SCALE}|(?![a-z\\d,.]))`);
const SCALE_ALONE = new RegExp(`(?:^|[^a-z])${SCALE}`);

/** The quantity a unit names: "1M" and "per million" = 1000000, "1,000" = 1000. Null when it names none. */
function readQuantity(text: string): number | null {
    const numbered = NUMBER_WITH_SCALE.exec(text);
    const scale = numbered ? numbered[2] : SCALE_ALONE.exec(text)?.[1];
    if (!numbered && !scale) return null;
    const count = numbered ? Number(numbered[1].replace(/,/g, '')) : 1;
    const quantity = count * (scale ? MULTIPLIERS[scale] : 1);
    return Number.isFinite(quantity) && quantity > 0 ? quantity : null;
}

const SUBSCRIPTION = /month|\bmo\b|year|\byr\b|annual|subscription|plan\b|\bseat/;
const YEARLY = /year|\byr\b|annual/;
const USAGE = /request|call|image|picture|video|audio|second|minute|hour|character|\bchar|word|step|generation|run\b|pixel|page|query|queries|search|usage|credit|gpu|song|frame/;

export function parsePriceUnit(unit?: string | null): PriceUnit {
    const text = (unit ?? '').trim().toLowerCase();
    if (!text) return { kind: 'token', perMillion: 1 };
    if (SUBSCRIPTION.test(text)) return { kind: 'subscription', period: YEARLY.test(text) ? 'year' : /month|\bmo\b/.test(text) ? 'month' : null };

    const isToken = /tok/.test(text);
    const label = text.replace(/^(?:per|\/)\s*/, '').replace(/^1\s+/, '');
    if (!isToken && USAGE.test(text)) return { kind: 'usage', label };

    const quantity = readQuantity(text);
    if (isToken) {
        if (quantity !== null) return { kind: 'token', perMillion: MILLION / quantity };
        return { kind: 'token', perMillion: /tokens|toks/.test(text) ? 1 : MILLION };
    }
    // A bare scale ("1M", "per million", "1K") is how token prices are abbreviated.
    if (quantity !== null && /^(?:[\d.,]+\s*)?(?:thousand|million|billion|mm|[kmb])$/.test(label)) {
        return { kind: 'token', perMillion: MILLION / quantity };
    }
    return { kind: 'other', label };
}
