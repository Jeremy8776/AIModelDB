import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { model } from '../../services/mcp/agentFixtures.test-utils';
import { SourceLinks } from './SourceLinks';

describe('SourceLinks', () => {
    it('names a source once, as the link to its page', () => {
        const url = 'https://huggingface.co/zai-org/GLM-5.3';
        render(<SourceLinks model={model({ id: 'glm', source: 'HuggingFace', url, repo: url })} />);
        expect(screen.getAllByText('HuggingFace')).toHaveLength(1);
        expect(screen.getByRole('link', { name: 'HuggingFace' }).getAttribute('href')).toBe(url);
    });

    it('names a source without a page as plain text', () => {
        render(<SourceLinks model={model({ id: 'llama', source: 'Groq', url: null, repo: null, links: [] })} />);
        expect(screen.getByText('Groq').closest('a')).toBeNull();
    });
});
