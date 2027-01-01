/**
 * Record text comes from open registries, so anyone can publish a description that is written
 * for an agent. This removes characters a person cannot see but a model reads: Unicode tag
 * characters, variation selectors, text-direction controls and marks, invisible operators, blank
 * Hangul letters, soft hyphens and zero-width spaces. The joiners U+200C and U+200D stay, because
 * Persian, Indic text and emoji need them, and so do U+FE0E and U+FE0F, which choose how an emoji looks.
 */
const HIDDEN = new RegExp([
    '[\\u00AD\\u061C\\u115F\\u1160\\u180E\\u200B\\u200E\\u200F\\u202A-\\u202E\\u2060-\\u206F\\u3164\\uFEFF\\uFFA0]',
    '[\\uFE00-\\uFE0D]', '[\\u{E0000}-\\u{E007F}]', '[\\u{E0100}-\\u{E01EF}]',
].join('|'), 'gu');

/** The same value with hidden characters removed from every string in it. */
function withoutHiddenText(value) {
    if (typeof value === 'string') return value.replace(HIDDEN, '');
    if (Array.isArray(value)) return value.map(withoutHiddenText);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, withoutHiddenText(v)]));
    return value;
}

/** A name on one line, without control characters, for a prompt the user must trust. */
function plainName(value, fallback, max = 80) {
    if (typeof value !== 'string') return fallback;
    return value.replace(/[\p{C}\p{Z}]+/gu, ' ').trim().slice(0, max).trim() || fallback;
}

module.exports = { withoutHiddenText, plainName };
