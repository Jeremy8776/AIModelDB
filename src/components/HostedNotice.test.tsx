import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const hosted = vi.hoisted(() => ({ on: true }));

vi.mock('../utils/hosted', async (original) => ({
    ...(await original<typeof import('../utils/hosted')>()),
    isHostedBuild: () => hosted.on,
}));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
    Trans: ({ i18nKey }: { i18nKey: string }) => i18nKey,
}));

import { HostedNotice, HOSTED_NOTICE_KEY } from './HostedNotice';
import { Header } from './layout/Header';
import { SectionEmptyState } from './SectionEmptyState';
import { EmptyState } from './EmptyState';

const getItem = localStorage.getItem as unknown as ReturnType<typeof vi.fn>;
const setItem = localStorage.setItem as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => {
    hosted.on = true;
    getItem.mockReset();
    setItem.mockReset();
});

describe('HostedNotice', () => {
    it('renders nothing outside the hosted build', () => {
        hosted.on = false;
        const { container } = render(<HostedNotice />);
        expect(container).toBeEmptyDOMElement();
    });

    it('shows the notice with a link to the desktop releases', () => {
        render(<HostedNotice />);
        expect(screen.getByText('hosted.notice')).toBeInTheDocument();
        const link = screen.getByRole('link', { name: 'hosted.download' });
        expect(link).toHaveAttribute('href', 'https://github.com/Jeremy8776/AIModelDB/releases');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    });

    it('can be dismissed and remembers it', () => {
        render(<HostedNotice />);
        fireEvent.click(screen.getByRole('button', { name: 'hosted.dismiss' }));
        expect(screen.queryByText('hosted.notice')).not.toBeInTheDocument();
        expect(setItem).toHaveBeenCalledWith(HOSTED_NOTICE_KEY, '1');
    });

    it('stays hidden once dismissed', () => {
        getItem.mockReturnValue('1');
        const { container } = render(<HostedNotice />);
        expect(container).toBeEmptyDOMElement();
    });
});

describe('hosted build has no dead sync buttons', () => {
    const headerProps = {
        query: '',
        onQueryChange: () => { },
        suggest: () => [],
        onOpenResult: () => { },
        searchRef: React.createRef<HTMLInputElement>() as React.RefObject<HTMLInputElement>,
        isSyncing: false,
        onAddModel: () => { },
        onImport: () => { },
        onSettings: () => { },
        theme: 'dark' as const,
    };

    it('Header hides the sync button when no handler is passed', () => {
        const { rerender } = render(<Header {...headerProps} />);
        expect(screen.queryByTitle('header.syncModels')).not.toBeInTheDocument();
        expect(screen.getByTitle('header.importModels')).toBeInTheDocument();
        rerender(<Header {...headerProps} onSync={() => { }} />);
        expect(screen.getByTitle('header.syncModels')).toBeInTheDocument();
    });

    it('SectionEmptyState offers import only', () => {
        const { rerender } = render(
            <SectionEmptyState title="Empty" description="Use Sync All" onSyncAll={() => { }} onImportCustom={() => { }} />
        );
        expect(screen.queryByText('emptyState.syncAll')).not.toBeInTheDocument();
        expect(screen.getByText('hosted.emptySection')).toBeInTheDocument();
        expect(screen.getByText('emptyState.importCustom')).toBeInTheDocument();

        hosted.on = false;
        rerender(<SectionEmptyState title="Empty" description="Use Sync All" onSyncAll={() => { }} onImportCustom={() => { }} />);
        expect(screen.getByText('emptyState.syncAll')).toBeInTheDocument();
    });

    it('EmptyState hides the data sources card when no handler is passed', () => {
        render(<EmptyState onImport={() => { }} />);
        expect(screen.queryByText('emptyState.setupSources')).not.toBeInTheDocument();
        expect(screen.getByText('emptyState.importFile')).toBeInTheDocument();
    });
});
