import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { saveEntityList } from '../services/storage/entityStorage';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('../services/storage/entityStorage', () => ({
    loadEntityList: vi.fn(async (key: string) => (key === 'aiModelDB_agentReview' ? [stored] : null)),
    saveEntityList: vi.fn(async () => undefined),
}));

import { AgentReviewModal } from './AgentReviewModal';
import { newPendingIds, useAgentReviewPopup } from '../hooks/useAgentReviewPopup';
import { addPending, loadReviewStore, rejectChange, resetReviewStoreForTests } from '../services/mcp/agentReviewStore';
import type { PendingChange } from '../services/mcp/agentReview';

const edit = (id: string, recordName = 'DeepSeek-R1'): PendingChange => ({
    id, type: 'edit', tool: 'enrich_model', args: {}, kind: 'model', recordId: id, recordName, client: 'Claude',
    createdAt: '2026-12-14T00:00:00.000Z', evidence_url: 'https://example.com/r1', changes: [{ field: 'parameters', before: '(none)', after: '671B' }],
});
const stored = edit('stored', 'Stored before restart');

function Harness() {
    const [open, setOpen] = useState(false);
    useAgentReviewPopup(() => setOpen(true));
    return <AgentReviewModal isOpen={open} onClose={() => setOpen(false)} />;
}

describe('agent review pop-up', () => {
    beforeEach(() => resetReviewStoreForTests());

    it('opens when a new agent change arrives, showing its before and after', async () => {
        render(<Harness />);
        await act(async () => { await loadReviewStore(); });
        expect(screen.queryByRole('dialog')).toBeNull();

        act(() => addPending(edit('a')));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByText('DeepSeek-R1')).toBeInTheDocument();
        expect(screen.getAllByText('671B')).toHaveLength(2);
        expect(screen.getByText('Stored before restart')).toBeInTheDocument();
    });

    it('does not open for changes stored before the app started', async () => {
        render(<Harness />);
        await act(async () => { await loadReviewStore(); });
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('stays closed after the user closes it, until another change arrives', async () => {
        render(<Harness />);
        await act(async () => { await loadReviewStore(); });
        act(() => addPending(edit('a')));
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByRole('dialog')).toBeNull();

        act(() => rejectChange('stored'));
        expect(screen.queryByRole('dialog')).toBeNull();

        act(() => addPending(edit('b')));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('opens for a change that arrives while the store is still loading, and keeps the stored queue', async () => {
        render(<Harness />);
        vi.mocked(saveEntityList).mockClear();
        await act(async () => {
            const load = loadReviewStore();
            addPending(edit('early'));
            await load;
        });
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        await act(async () => { await Promise.resolve(); });
        const saved = vi.mocked(saveEntityList).mock.calls.filter(([key]) => key === 'aiModelDB_agentReview').map(([, list]) => (list as PendingChange[]).map(c => c.id));
        expect(saved).toEqual([['stored', 'early']]);
    });

    it('newPendingIds lists only unseen ids', () => {
        expect(newPendingIds(new Set(['a']), [{ id: 'a' }, { id: 'b' }])).toEqual(['b']);
    });
});
