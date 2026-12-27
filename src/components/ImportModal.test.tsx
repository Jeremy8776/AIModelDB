import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { EntityType, MCPServer, Model } from '../types';

const tab = vi.hoisted(() => ({ active: 'models' as EntityType }));
vi.mock('react-i18next', () => import('../test/fakeTranslation'));
vi.mock('../context/EntityTypeContext', () => ({ useEntityType: () => ({ activeEntity: tab.active }) }));

import { ImportModal } from './ImportModal';

const onImport = vi.fn<(models: Model[]) => void>();
const onImportEntities = vi.fn();
const onClose = vi.fn();

const open = () => render(
    <ImportModal isOpen onClose={onClose} onImport={onImport} onImportEntities={onImportEntities} addConsoleLog={() => { }} />
);
const button = (name: RegExp | string) => screen.getByRole('button', { name });
const importButton = () => screen.findByRole('button', { name: /^import\.importButton/ });
const choose = (file: File) => fireEvent.change(document.getElementById('file-upload')!, { target: { files: [file] } });
const importedNames = () => onImport.mock.calls[0][0].map(m => m.name);

function workbookFile(): File {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet([{ name: 'Good Model', provider: 'P' }]), 'S');
    return new File([XLSX.write(book, { type: 'array', bookType: 'xlsx' })], 'm.xlsx');
}

beforeEach(() => {
    tab.active = 'models';
    vi.clearAllMocks();
});
afterEach(() => { delete window.electronAPI; });

describe('ImportModal', () => {
    it('keeps an Excel preview when Process is pressed', async () => {
        open();
        choose(workbookFile());
        await importButton();
        fireEvent.click(button('import.process'));
        fireEvent.click(await importButton());
        expect(importedNames()).toEqual(['Good Model']);
        expect(onClose).toHaveBeenCalled();
    });

    it('takes a dropped file, wherever in the dialog it lands', async () => {
        open();
        const file = new File(['name,tags\nDropped,a;b'], 'm.csv');
        const accepted = !fireEvent.drop(screen.getByRole('dialog'), { dataTransfer: { types: ['Files'], files: [file] } });
        expect(accepted).toBe(true); // preventDefault, or the window would open the file
        fireEvent.click(await importButton());
        expect(onImport.mock.calls[0][0][0]).toMatchObject({ name: 'Dropped', tags: ['a', 'b'] });
    });

    it('reads accents correctly from a URL', async () => {
        const base64 = Buffer.from(JSON.stringify([{ name: 'Modèle 通义' }]), 'utf8').toString('base64');
        window.electronAPI = { proxyImportUrl: async () => ({ success: true, base64 }) } as unknown as Window['electronAPI'];
        open();
        fireEvent.click(button('import.tabs.url'));
        fireEvent.change(screen.getByLabelText('import.enterUrl'), { target: { value: 'https://e.test/a.json' } });
        fireEvent.click(button('import.fetch'));
        fireEvent.click(await importButton());
        expect(importedNames()).toEqual(['Modèle 通义']);
    });

    it('imports pasted CSV', async () => {
        open();
        fireEvent.click(button('import.tabs.paste'));
        fireEvent.change(screen.getByLabelText('import.pasteData'), { target: { value: 'name,provider\nA,B\nC,D' } });
        fireEvent.click(button('import.process'));
        fireEvent.click(await importButton());
        expect(importedNames()).toEqual(['A', 'C']);
    });

    it('says why when no rows are found', async () => {
        open();
        choose(new File(['colour,size\nred,3'], 'm.csv'));
        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Found 1 rows, but none could be read'));
        choose(new File(['{"error":"x"}'], 'm.json'));
        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('no list of models'));
        expect(screen.queryByRole('button', { name: /^import\.importButton/ })).not.toBeInTheDocument();
    });

    it('imports into the list it was opened from', async () => {
        tab.active = 'mcp';
        open();
        choose(new File(['name,url\nFiles,https://a.test'], 'servers.csv'));
        fireEvent.click(await importButton());
        const [servers, skills] = onImportEntities.mock.calls[0] as [MCPServer[], unknown[]];
        expect(servers).toMatchObject([{ name: 'Files', websiteUrl: 'https://a.test' }]);
        expect(skills).toEqual([]);
        expect(onImport).not.toHaveBeenCalled();
    });

    it('starts empty each time it opens', async () => {
        const props = { onClose, onImport, onImportEntities, addConsoleLog: () => { } };
        const { rerender } = render(<ImportModal isOpen {...props} />);
        choose(new File(['name\nOld'], 'm.csv'));
        await importButton();
        rerender(<ImportModal isOpen={false} {...props} />);
        rerender(<ImportModal isOpen {...props} />);
        expect(screen.queryByRole('button', { name: /^import\.importButton/ })).not.toBeInTheDocument();
    });
});
