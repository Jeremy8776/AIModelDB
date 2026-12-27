/** Settings > History: a snapshot that fails must never read as a success. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key }),
}));
const saveSnapshot = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useSyncHistory', () => ({ useSyncHistory: () => ({ history: [], saveSnapshot }) }));
import { SHOW_CONFIRMATION_EVENT } from '../../utils/confirmation';
import { HistorySection } from './HistorySection';

const alerted = vi.fn();
beforeEach(() => { alerted.mockReset(); window.addEventListener(SHOW_CONFIRMATION_EVENT, alerted); });
afterEach(() => window.removeEventListener(SHOW_CONFIRMATION_EVENT, alerted));

describe('manual snapshot', () => {
  it.each([[true, 1, 0], [false, 0, 1]])('saved: %s', async (saved, logs, alerts) => {
    saveSnapshot.mockResolvedValue(saved);
    const addConsoleLog = vi.fn();
    render(<HistorySection currentModels={[]} onRestore={() => { }} addConsoleLog={addConsoleLog} />);
    await act(async () => { fireEvent.click(screen.getByText('settings.history.createSnapshot')); });
    expect(addConsoleLog).toHaveBeenCalledTimes(logs);
    expect(alerted).toHaveBeenCalledTimes(alerts);
  });
});
