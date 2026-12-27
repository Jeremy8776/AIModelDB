import { describe, expect, it } from 'vitest';
import { resolveSourceLinks } from './sourceLinks';

const HF = 'https://huggingface.co/zai-org/GLM-5.3';
const OR = 'https://openrouter.ai/z-ai/glm-5.3';
const AA = 'https://artificialanalysis.ai/models/glm-5-3';

describe('resolveSourceLinks', () => {
    it('shows a single source once, as a link', () => {
        const once = [{ label: 'HuggingFace', url: HF }];
        expect(resolveSourceLinks({ source: 'HuggingFace', url: HF, repo: HF })).toEqual(once);
        expect(resolveSourceLinks({ source: 'HuggingFace', url: HF, repo: HF, links: [{ label: 'HuggingFace', url: `${HF}/` }] })).toEqual(once);
    });

    it('links each source of a merged model to its own page, whatever the stored labels say', () => {
        const links = [{ label: 'ArtificialAnalysis', url: OR }, { label: 'Repository', url: HF }, { label: 'OpenRouter', url: AA }];
        expect(resolveSourceLinks({ source: 'ArtificialAnalysis, HuggingFace, OpenRouter', url: OR, repo: HF, links })).toEqual([
            { label: 'ArtificialAnalysis', url: AA },
            { label: 'HuggingFace', url: HF },
            { label: 'OpenRouter', url: OR },
        ]);
    });

    it('still names a source that has no page', () => {
        expect(resolveSourceLinks({ source: 'Groq, HuggingFace', url: HF })).toEqual([
            { label: 'Groq', url: null },
            { label: 'HuggingFace', url: HF },
        ]);
        expect(resolveSourceLinks({ source: 'Manual' })).toEqual([{ label: 'Manual', url: null }]);
    });

    it('lists pages that are not a source last, under their own name', () => {
        const links = [{ label: 'Docs', url: 'https://example.com/docs' }, { label: 'Repository', url: 'https://github.com/o/r' }];
        expect(resolveSourceLinks({ source: 'OpenRouter', url: OR, links })).toEqual([
            { label: 'OpenRouter', url: OR }, ...links,
        ]);
        expect(resolveSourceLinks({ source: 'OpenRouter', url: OR, repo: HF })[1]).toEqual({ label: 'Hugging Face', url: HF });
    });

    it('tells a second page at the same source apart by its path', () => {
        const links = [{ label: 'HuggingFace', url: `${HF}-FP8` }];
        expect(resolveSourceLinks({ source: 'HuggingFace', url: HF, links })[1]).toEqual({ label: 'zai-org/GLM-5.3-FP8', url: `${HF}-FP8` });
    });

    it('matches a source with no known address by its label', () => {
        const url = 'https://acme.test/model';
        expect(resolveSourceLinks({ source: 'Acme', url })).toEqual([{ label: 'Acme', url }]);
    });

    it('drops addresses that are not web pages', () => {
        expect(resolveSourceLinks({ source: 'Acme', url: 'javascript:alert(1)' })).toEqual([{ label: 'Acme', url: null }]);
    });
});
