import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lockConnectSrc, rewriteCspForHosted } from './hostedCsp';

const page = (policy: string) =>
    `<head>\n  <meta http-equiv="Content-Security-Policy"\n    content="${policy}" />\n</head>`;

const cspOf = (html: string) => /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(html)![1];

describe('lockConnectSrc', () => {
    it('replaces every connect-src source with self', () => {
        const out = lockConnectSrc("default-src 'self'; connect-src 'self' https://api.openai.com http://127.0.0.1:11434; img-src 'self' https:;");
        expect(out).toBe("default-src 'self'; connect-src 'self'; img-src 'self' https:;");
    });

    it('keeps the style and font directives as they were', () => {
        const out = lockConnectSrc("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; connect-src https://huggingface.co");
        expect(out).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
        expect(out).toContain("font-src 'self' https://fonts.gstatic.com data:");
        expect(out).not.toContain('huggingface');
    });

    it('throws when there is no connect-src to lock', () => {
        expect(() => lockConnectSrc("default-src 'self'; img-src https:")).toThrow(/no connect-src/);
    });
});

describe('rewriteCspForHosted', () => {
    it('locks the meta tag and leaves the rest of the page alone', () => {
        const html = page("default-src 'self'; connect-src 'self' https://api.github.com;");
        const out = rewriteCspForHosted(html);
        expect(cspOf(out)).toBe("default-src 'self'; connect-src 'self';");
        expect(out.startsWith('<head>')).toBe(true);
        expect(out.endsWith('</head>')).toBe(true);
    });

    it('throws when the page has no CSP meta tag', () => {
        expect(() => rewriteCspForHosted('<head></head>')).toThrow(/no Content-Security-Policy/);
    });

    it('locks the real index.html: no remote or local host is left in connect-src', () => {
        const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
        const policy = cspOf(rewriteCspForHosted(html));
        const connect = policy.split(';').map(d => d.trim()).find(d => d.startsWith('connect-src'));
        expect(connect).toBe("connect-src 'self'");
        expect(policy).toContain('https://fonts.googleapis.com');
        expect(policy).toContain('https://fonts.gstatic.com');
        expect(policy).not.toMatch(/openai|anthropic|huggingface|localhost|127\.0\.0\.1|ws:/);
    });
});
