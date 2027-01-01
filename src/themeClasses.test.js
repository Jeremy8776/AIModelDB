/**
 * Every class with a theme colour must give CSS. Tailwind drops a class it cannot read without a
 * word: "bg-accent/10" and "bg-secondary" had no effect for months.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import config from '../tailwind.config.js';

const sources = readdirSync('src', { recursive: true })
    .filter(file => file.endsWith('.tsx') && !file.includes('.test.'))
    .map(file => readFileSync(join('src', file), 'utf8'));

const COLOUR_CLASS = /(?<![\w./$-])(?:[a-z-]+(?:\/[a-z]+)?:)*(?:bg|text|border|ring|from|via|to|divide|fill|stroke|outline|placeholder|caret|accent)-(?:accent|bg|card|input|border|text|primary|secondary|subtle|muted|foreground|elevated)(?:-[a-z]+)*(?:\/\d+)?(?![\w/-])/g;

const cssFor = async classes => (await postcss([
    tailwind({ ...config, content: [{ raw: classes.join(' ') }] }),
]).process('@tailwind utilities;', { from: undefined })).css.replace(/\\/g, '');

describe('theme colour classes', () => {
    it('all give CSS', async () => {
        const used = [...new Set(sources.flatMap(text => text.match(COLOUR_CLASS) ?? []))];
        expect(used.length).toBeGreaterThan(40);
        const css = await cssFor(used);
        expect(used.filter(name => !css.includes(`.${name}`))).toEqual([]);
    });

    it('the dark styles follow the theme of the app', async () => {
        const css = await cssFor(['dark:bg-zinc-800']);
        expect(css).toContain('[data-theme="dark"]');
        expect(css).not.toContain('prefers-color-scheme');
    });
});
