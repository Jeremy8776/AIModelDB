import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ImportToastData } from '../../hooks/useModalState';
import { countFailedSources } from './failedSources';
import { ImportToast } from './ImportToast';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));

const toast: ImportToastData = { scope: 'sync', found: 5, added: 1, updated: 0, flagged: 0 };
const breakdown = { models: 5, mcp: 2, skills: 0 };

describe('countFailedSources', () => {
    const errors = { models: [{}], mcp: 'glama: Request failed: 401 · smithery: timed out', skills: 'github: 500' };

    it('counts all three lists after a sync of all three', () => {
        expect(countFailedSources({ ...toast, entityBreakdown: breakdown }, errors)).toBe(4);
    });

    it('counts only model sources after a sync of models, and none after an import', () => {
        expect(countFailedSources(toast, errors)).toBe(1);
        expect(countFailedSources({ ...toast, scope: 'import' }, errors)).toBe(0);
    });
});

describe('ImportToast', () => {
    it('does not call a sync with failed sources complete', () => {
        render(<ImportToast importToast={toast} failedSources={2} onDismiss={() => { }} theme="dark" />);
        expect(screen.getByText(/Failed sources: 2/)).toBeInTheDocument();
        expect(screen.queryByText('Source sync complete')).toBeNull();
    });

    it('says complete when every source worked', () => {
        render(<ImportToast importToast={toast} onDismiss={() => { }} theme="dark" />);
        expect(screen.getByText('Source sync complete')).toBeInTheDocument();
    });
});
