/** Agent review rows: the headings of the before and after table. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../context/ModalContext', () => ({ useModal: () => ({ setShowAgentReview: () => {} }) }));

import { addPending, resetReviewStoreForTests } from '../../services/mcp/agentReviewStore';
import { AgentReviewItems } from './AgentReviewList';

afterEach(() => resetReviewStoreForTests());

describe('Agent review rows', () => {
    // jsdom does no layout. A browser centres a th unless the th itself is aligned, so check the class there.
    it('aligns every heading to the start, like the values below it', async () => {
        render(<AgentReviewItems />);
        await act(async () => addPending({
            id: 'c1', type: 'edit', tool: 'enrich_model', args: {}, kind: 'model', recordId: 'm1', recordName: 'Model',
            createdAt: '2026-12-28T10:00:00.000Z', evidence_url: '', changes: [{ field: 'license', before: 'Unknown', after: 'MIT' }],
        }));
        const headings = screen.getAllByRole('columnheader');
        expect(headings.map(heading => heading.textContent)).toEqual(
            ['field', 'before', 'after'].map(key => `settings.agentAccess.review.${key}`));
        headings.forEach(heading => expect(heading).toHaveClass('text-start'));
    });
});
