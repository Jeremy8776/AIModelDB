import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DialogBoundary } from './DialogBoundary';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));

function Broken(): never {
    throw new Error('bad record');
}

function App() {
    const [open, setOpen] = useState(true);
    return (
        <>
            <button onClick={() => setOpen(true)}>table</button>
            <DialogBoundary name="Editor" onClose={() => setOpen(false)}>{open && <Broken />}</DialogBoundary>
        </>
    );
}

describe('DialogBoundary', () => {
    afterEach(() => vi.restoreAllMocks());

    it('keeps the app up when a dialog breaks, and closing it clears the error', () => {
        vi.spyOn(console, 'error').mockImplementation(() => { });
        render(<App />);
        expect(screen.getByText('table')).toBeInTheDocument();
        expect(screen.getByRole('dialog')).toHaveTextContent('This window could not be shown');

        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(screen.getByText('table')).toBeInTheDocument();
    });
});
