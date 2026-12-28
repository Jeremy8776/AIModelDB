import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeT as t } from '../test/fakeTranslation';
import { describeSourceError, describeSyncError, SyncErrorBanner } from './SyncErrorBanner';

vi.mock('react-i18next', () => import('../test/fakeTranslation'));

describe('describeSyncError', () => {
    it('explains auth failures with the source name and where to fix it', () => {
        const text = describeSyncError(t, 'glama: Request failed: 401');
        expect(text).toMatch(/^Glama: access was denied/);
        expect(text).toMatch(/Settings > Data Sources/);
    });

    it('keeps messages that were already written for people', () => {
        const message = 'Glama needs an API key. Add a Glama API key in Settings > Data Sources.';
        expect(describeSyncError(t, message)).toBe(message);
    });

    it('explains rate limits, outages and connection problems', () => {
        expect(describeSyncError(t, 'github: GitHub search failed: 429 rate limit exceeded')).toMatch(/rate limited/);
        expect(describeSyncError(t, 'npm: Request failed: 503')).toMatch(/having problems.*503/);
        expect(describeSyncError(t, 'pypi: fetch failed')).toMatch(/could not connect/);
    });

    it('does not blame the connection for a slow server', () => {
        expect(describeSyncError(t, 'pypi: Request timed out after 45s')).toMatch(/did not answer in time/);
        const partial = '1 of 7 requests failed, so some records are missing. Request timed out after 45s';
        expect(describeSourceError(t, { source: 'MTEB', message: partial })).toBe(`MTEB: ${partial}`);
    });

    it('passes unknown errors through, labelled with the source', () => {
        expect(describeSyncError(t, 'mcp-registry: schema mismatch')).toMatch(/: schema mismatch$/);
    });
});

describe('Models sync errors', () => {
    it('names the source, also when its name has a space', () => {
        expect(describeSourceError(t, { source: 'Hugging Face', message: 'Request failed: 401' }))
            .toBe('Hugging Face: access was denied. Check the API key or token in Settings.');
        expect(describeSourceError(t, { source: 'Local Ollama', message: 'Ollama did not answer at http://127.0.0.1:11434. Is it running?' }))
            .toBe('Local Ollama: Ollama did not answer at http://127.0.0.1:11434. Is it running?');
    });

    it('offers to turn off a source that refuses the region, and no other', () => {
        const onTurnOff = vi.fn();
        render(<SyncErrorBanner theme="dark" onTurnOff={onTurnOff} errors={[
            { source: 'Civitai', message: 'civitai.com is not available in your region (451).', blockedSourceId: 'civitai' },
            { source: 'GitHub', message: 'Request failed: 503' },
        ]} />);
        fireEvent.click(screen.getByRole('button', { name: /^Turn off/ }));
        expect(screen.getByRole('button', { name: 'Turn off Civitai' })).toBeInTheDocument();
        expect(onTurnOff).toHaveBeenCalledExactlyOnceWith('civitai');
    });

    it('offers the same for the text of an MCP or Skills sync', () => {
        const onTurnOff = vi.fn();
        render(<SyncErrorBanner theme="dark" onTurnOff={onTurnOff}
            message={'glama: Request failed: 503 \u00b7 pulsemcp: api.pulsemcp.com is not available in your region (451).'} />);
        fireEvent.click(screen.getByRole('button', { name: 'Turn off PulseMCP' }));
        expect(screen.getAllByRole('button', { name: /^Turn off/ })).toHaveLength(1);
        expect(onTurnOff).toHaveBeenCalledExactlyOnceWith('pulsemcp');
    });

    it('lists every failed source, and shows nothing when there is none', () => {
        const { rerender } = render(<SyncErrorBanner theme="dark" errors={[
            { source: 'OpenRouter', message: 'schema mismatch' },
            { source: 'GitHub', message: 'Request failed: 503' },
        ]} />);
        expect(screen.getByRole('alert')).toHaveTextContent('OpenRouter: schema mismatch');
        expect(screen.getByRole('alert')).toHaveTextContent('GitHub: the service is having problems');
        rerender(<SyncErrorBanner theme="dark" errors={[]} />);
        expect(screen.queryByRole('alert')).toBeNull();
    });
});
