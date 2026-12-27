import { describe, it, expect } from 'vitest';
import { isHttpUrl, safeHref, resolveDisplayLinks } from './external-links';

describe('isHttpUrl', () => {
    it('accepts http and https', () => {
        expect(isHttpUrl('https://example.com')).toBe(true);
        expect(isHttpUrl('http://example.com/path?q=1')).toBe(true);
    });

    it('rejects dangerous schemes from untrusted source metadata', () => {
        expect(isHttpUrl('javascript:alert(1)')).toBe(false);
        expect(isHttpUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
        expect(isHttpUrl('file:///C:/Windows/System32')).toBe(false);
        expect(isHttpUrl('\\\\attacker\\share')).toBe(false);
    });

    it('rejects garbage / empty input', () => {
        expect(isHttpUrl('')).toBe(false);
        expect(isHttpUrl('not a url')).toBe(false);
    });
});

describe('safeHref', () => {
    it('passes http(s) URLs through and drops everything else', () => {
        expect(safeHref('https://example.com/a')).toBe('https://example.com/a');
        expect(safeHref('javascript:alert(1)')).toBeUndefined();
        expect(safeHref('data:text/html,x')).toBeUndefined();
        expect(safeHref(null)).toBeUndefined();
        expect(safeHref('')).toBeUndefined();
    });
});

describe('resolveDisplayLinks', () => {
    it('uses the model links when there are any', () => {
        const links = [{ label: 'Docs', url: 'https://example.com/docs' }];
        expect(resolveDisplayLinks({ links, url: 'https://example.com', repo: 'https://example.com/repo', source: 'HuggingFace' })).toEqual(links);
    });

    it('names a Hugging Face repository as such, once', () => {
        const repo = 'https://huggingface.co/zai-org/GLM-5.3';
        expect(resolveDisplayLinks({ links: [{ label: 'Repository', url: repo }], source: 'OpenRouter' })).toEqual([{ label: 'Hugging Face', url: repo }]);
        expect(resolveDisplayLinks({ url: 'https://openrouter.ai/z-ai/glm-5.3', repo, source: 'OpenRouter' })[1]).toEqual({ label: 'Hugging Face', url: repo });
        expect(resolveDisplayLinks({ url: repo, repo, source: 'HuggingFace' })).toEqual([{ label: 'HuggingFace', url: repo }]);
    });

    it('falls back to the primary url, labelled with the first source, then the repo', () => {
        expect(resolveDisplayLinks({ links: [], url: 'https://hf.co/m', repo: 'https://github.com/o/r', source: 'HuggingFace, GitHub' })).toEqual([
            { label: 'HuggingFace', url: 'https://hf.co/m' },
            { label: 'Repository', url: 'https://github.com/o/r' },
        ]);
    });

    it('returns an empty list when the model has nothing to link to', () => {
        expect(resolveDisplayLinks({ source: 'Manual' })).toEqual([]);
    });
});
