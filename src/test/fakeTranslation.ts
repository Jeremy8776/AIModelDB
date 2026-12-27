/**
 * Stand-in for `useTranslation` in component tests: returns the key, or the
 * `defaultValue` with its placeholders filled in when the call has one.
 *
 *   vi.mock('react-i18next', () => import('../test/fakeTranslation'));
 */
import type { TFunction } from 'i18next';

type Options = Record<string, unknown> & { defaultValue?: string };

const t = (key: string, options: Options = {}) =>
    (options.defaultValue ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(options[name]));

/** The same function for code that takes `t` as an argument. */
export const fakeT = t as unknown as TFunction;

export const useTranslation = () => ({ t });
