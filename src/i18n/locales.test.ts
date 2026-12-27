/**
 * Keeps the ten locale files level with each other and with the code.
 *
 * Invariants checked here:
 * - every file has the same keys. A key used with `count` may be split into plural forms, and
 *   then it needs exactly the forms its own language has.
 * - every text has the same {{placeholders}} as the English one, and no text is empty.
 * - every key the code asks for exists in en.json, with the same words as its default text.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { PROVIDER_ERROR_TEXT } from '../services/api/providers/provider-error';

type Texts = Record<string, string>;

const SRC = path.resolve(__dirname, '..');
const LOCALES = path.join(__dirname, 'locales');
const PLURAL = /_(zero|one|two|few|many|other)$/;

function flatten(node: object, prefix = '', out: Texts = {}): Texts {
    for (const [key, value] of Object.entries(node)) {
        if (typeof value === 'object' && value) flatten(value, `${prefix}${key}.`, out);
        else out[prefix + key] = value;
    }
    return out;
}

const languages = fs.readdirSync(LOCALES).map(file => file.replace('.json', '')).sort();
const texts = Object.fromEntries(languages.map(code =>
    [code, flatten(JSON.parse(fs.readFileSync(path.join(LOCALES, `${code}.json`), 'utf8')))]
)) as Record<string, Texts>;
const en = texts.en;

const formsOf = (table: Texts, key: string) =>
    Object.keys(table).filter(k => PLURAL.test(k) && k.replace(PLURAL, '') === key).map(k => PLURAL.exec(k)![1]);

/** The key without its plural form, but only where the file really has a plural group. */
const baseKeys = (table: Texts) =>
    new Set(Object.keys(table).map(k => (`${k.replace(PLURAL, '')}_other` in table ? k.replace(PLURAL, '') : k)));

const placeholders = (text: string) => [...new Set(text.match(/\{\{\s*[\w.]+\s*\}\}/g) ?? [])].sort();
const textFor = (table: Texts, key: string): string | undefined => table[key] ?? table[`${key}_other`];

interface Used { key: string; text?: string; at: string }

function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return entry.name === 'test' ? [] : sourceFiles(full);
        return /\.tsx?$/.test(entry.name) && !/\.test\.|\.d\.ts$/.test(entry.name) ? [full] : [];
    });
}

function literalKeys(node: ts.Node): string[] {
    if (ts.isStringLiteralLike(node)) return [node.text];
    if (ts.isParenthesizedExpression(node)) return literalKeys(node.expression);
    if (ts.isConditionalExpression(node)) return [...literalKeys(node.whenTrue), ...literalKeys(node.whenFalse)];
    return [];
}

function defaultText(arg: ts.Expression | undefined): string | undefined {
    if (!arg) return undefined;
    if (ts.isStringLiteralLike(arg)) return arg.text;
    if (!ts.isObjectLiteralExpression(arg)) return undefined;
    for (const prop of arg.properties) {
        if (ts.isPropertyAssignment(prop) && prop.name.getText() === 'defaultValue' && ts.isStringLiteralLike(prop.initializer)) {
            return prop.initializer.text;
        }
    }
    return undefined;
}

/** Every literal key passed to `t(...)`, `i18n.t(...)`, `safeText(...)` or `<Trans i18nKey>`. */
function usedKeys(): Used[] {
    const used: Used[] = [];
    for (const file of sourceFiles(SRC)) {
        const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
        const at = path.relative(SRC, file);
        const visit = (node: ts.Node) => {
            if (ts.isCallExpression(node) && /(^|\.)(t|safeText)$/.test(node.expression.getText()) && node.arguments.length) {
                const text = defaultText(node.arguments[1]);
                for (const key of literalKeys(node.arguments[0])) used.push({ key, text, at });
            }
            if (ts.isJsxAttribute(node) && node.name.getText() === 'i18nKey' && node.initializer && ts.isStringLiteral(node.initializer)) {
                used.push({ key: node.initializer.text, at });
            }
            ts.forEachChild(node, visit);
        };
        visit(source);
    }
    return used;
}

describe('locale files', () => {
    it('are the ten languages the app offers', () => {
        expect(languages).toEqual(['ar', 'de', 'en', 'es', 'fr', 'ja', 'ko', 'pt', 'ru', 'zh']);
    });

    it.each(languages)('%s has the same keys as English', code => {
        const mine = baseKeys(texts[code]);
        const english = baseKeys(en);
        expect({
            missing: [...english].filter(key => !mine.has(key)),
            extra: [...mine].filter(key => !english.has(key)),
        }).toEqual({ missing: [], extra: [] });
    });

    it.each(languages)('%s has every plural form of its language', code => {
        const needed = [...new Intl.PluralRules(code).resolvedOptions().pluralCategories].sort();
        const wrong = [...baseKeys(texts[code])]
            .map(key => ({ key, forms: formsOf(texts[code], key).sort() }))
            .filter(({ key, forms }) => forms.length > 0 && (key in texts[code] || forms.join() !== needed.join()));
        expect(wrong).toEqual([]);
    });

    it.each(languages)('%s keeps the placeholders and has no empty text', code => {
        const wrong = Object.entries(texts[code]).filter(([key, text]) => {
            if (typeof text !== 'string' || !text.trim()) return true;
            const english = textFor(en, key) ?? textFor(en, key.replace(PLURAL, ''));
            if (english === undefined) return false; // reported by the key test
            // "one model" may spell the number out, so these forms may leave {{count}} away.
            const spelled = /_(zero|one|two)$/.test(key);
            const want = placeholders(english).filter(p => !(spelled && p === '{{count}}' && !text.includes(p)));
            return want.join() !== placeholders(text).join();
        });
        expect(wrong).toEqual([]);
    });
});

describe('keys used in the code', () => {
    const used = usedKeys();

    it('finds the calls', () => {
        expect(used.length).toBeGreaterThan(500);
    });

    it('all exist in en.json', () => {
        const missing = used.filter(({ key }) => textFor(en, key) === undefined).map(({ key, at }) => `${key} (${at})`);
        expect([...new Set(missing)]).toEqual([]);
    });

    it('say the same in the code and in en.json', () => {
        const differs = used.filter(({ key, text }) => text !== undefined && textFor(en, key) !== undefined && textFor(en, key) !== text);
        expect(differs).toEqual([]);
    });

    it('cover every provider error', () => {
        const provided = Object.fromEntries(Object.keys(PROVIDER_ERROR_TEXT).map(kind => [kind, en[`providerErrors.${kind}`]]));
        expect(provided).toEqual(PROVIDER_ERROR_TEXT);
    });
});
