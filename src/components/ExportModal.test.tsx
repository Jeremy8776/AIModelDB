import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => import('../test/fakeTranslation'));

import { ExportModal } from './ExportModal';
import { Toolbar } from './layout/Toolbar';

const onExport = vi.fn();
const onExportDatabase = vi.fn();
const props = () => ({
    isOpen: true, onClose: () => { }, onExport, onExportDatabase, totalModels: 12, theme: 'dark' as const,
    currentFilters: { query: 'llama', domainPick: 'LLM' as const, includeTags: ['chat'], favoritesOnly: false },
});
const run = () => fireEvent.click(screen.getByRole('button', { name: 'export.exportButton' }));
const pick = (label: RegExp) => fireEvent.click(screen.getByRole('radio', { name: label }));

beforeEach(() => vi.clearAllMocks());

describe('ExportModal', () => {
    it('offers the full database, as JSON only', () => {
        render(<ExportModal {...props()} />);
        expect(screen.getByRole('button', { name: /CSV/ })).toBeDisabled();
        run();
        expect(onExportDatabase).toHaveBeenCalledTimes(1);
        expect(onExport).not.toHaveBeenCalled();
    });

    it('offers all models in any format', () => {
        render(<ExportModal {...props()} />);
        pick(/All models/);
        fireEvent.click(screen.getByRole('button', { name: /CSV/ }));
        run();
        expect(onExport).toHaveBeenCalledWith('csv', 'all');
    });

    it('starts the filtered list from the current search and filters, and shows them', () => {
        render(<ExportModal {...props()} />);
        pick(/export\.customFilter/);
        expect(screen.getByText('Also applied from the list: llama, chat')).toBeInTheDocument();
        run();
        expect(onExport).toHaveBeenCalledWith('json', 'custom', expect.objectContaining({ query: 'llama', domainPick: 'LLM' }));
    });

    it('keeps filter changes when the page behind it re-renders', () => {
        const { rerender } = render(<ExportModal {...props()} />);
        pick(/export\.customFilter/);
        fireEvent.change(screen.getByRole('slider'), { target: { value: '3000' } });
        rerender(<ExportModal {...props()} />);
        run();
        expect(onExport).toHaveBeenCalledWith('json', 'custom', expect.objectContaining({ minDownloads: 3000 }));
    });

    it('filters by the licence type, not by its translated label', () => {
        render(<ExportModal {...props()} />);
        pick(/export\.customFilter/);
        fireEvent.click(screen.getByRole('combobox', { name: 'filters.licenseType' }));
        fireEvent.click(screen.getByRole('option', { name: 'licenses.Copyleft' }));
        run();
        expect(onExport).toHaveBeenCalledWith('json', 'custom', expect.objectContaining({ licenseTypes: ['Copyleft'] }));
    });

    it('leaves the full database out when the caller cannot export it', () => {
        render(<ExportModal {...props()} onExportDatabase={undefined} />);
        expect(screen.queryByRole('radio', { name: /export\.entireDatabase/ })).not.toBeInTheDocument();
    });
});

describe('Toolbar labels', () => {
    it('are translated', () => {
        const noop = () => { };
        render(<Toolbar isSyncing={false} syncProgress={null} pageSize={50} onPageSizeChange={noop} page={1} totalPages={1}
            onPageChange={noop} onExport={noop} onDeleteDatabase={noop} onValidateModels={noop} theme="dark" />);
        for (const key of ['toolbar.export', 'toolbar.deleteDatabase', 'toolbar.validate']) {
            expect(screen.getByRole('button', { name: key })).toBeInTheDocument();
        }
    });
});
