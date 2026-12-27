/**
 * Translated text for code outside React hooks: class components, crash screens and plain
 * functions that format a value.
 *
 * Invariants: it never throws, and it always returns text. Before i18next has started, or
 * when it cannot start at all, the caller gets the English text it passed in.
 * It imports i18next itself and not ./index, so that a test which mocks react-i18next can
 * still load the components that use it.
 */
import i18next from 'i18next';

type Values = Record<string, string | number>;

const fill = (text: string, values: Values) =>
    text.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

export function safeText(key: string, english: string, values: Values = {}): string {
    try {
        const text: unknown = i18next.isInitialized ? i18next.t(key, { ...values, defaultValue: english }) : undefined;
        if (typeof text === 'string' && text) return text;
    } catch { /* a broken translation must not break a crash screen */ }
    return fill(english, values);
}
