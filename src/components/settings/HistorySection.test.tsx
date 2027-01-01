/** Settings > History: a snapshot that fails must never read as a success, and a restore keeps a way back. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key }),
}));
const actions = vi.hoisted(() => ({ history: [] as object[], snapshotList: vi.fn(), readSnapshot: vi.fn(), clearHistory: vi.fn(), deleteSnapshot: vi.fn() }));
vi.mock('../../hooks/useSyncHistory', () => ({ useSyncHistory: () => actions }));
const clearSyncCursors = vi.hoisted(() => vi.fn());
vi.mock('../../services/sync/syncCursor', () => ({ clearSyncCursors }));
import { model, server, skill } from '../../services/mcp/agentFixtures.test-utils';
import { SHOW_CONFIRMATION_EVENT } from '../../utils/confirmation';
import { HistorySection } from './HistorySection';

const dialog = vi.fn();
const onDialog = (event: Event) => dialog((event as CustomEvent).detail);
beforeEach(() => {
  vi.clearAllMocks();
  actions.history = [];
  actions.snapshotList.mockResolvedValue(true);
  window.addEventListener(SHOW_CONFIRMATION_EVENT, onDialog);
});
afterEach(() => window.removeEventListener(SHOW_CONFIRMATION_EVENT, onDialog));

function mount(isSyncing = false) {
  const lists = {
    model: { items: [model()], replace: vi.fn() },
    mcp_server: { items: [server()], replace: vi.fn() },
    skill: { items: [skill()], replace: vi.fn() },
  };
  const addConsoleLog = vi.fn();
  render(<HistorySection lists={lists} isSyncing={isSyncing} addConsoleLog={addConsoleLog} />);
  return { lists, addConsoleLog };
}

describe('manual snapshot', () => {
  it.each([[true, 1, 0], [false, 0, 1]])('saved: %s', async (saved, logs, alerts) => {
    actions.snapshotList.mockResolvedValue(saved);
    const { addConsoleLog } = mount();
    await act(async () => { fireEvent.click(screen.getByText('settings.history.createSnapshot')); });
    expect(actions.snapshotList.mock.calls.map(call => [call[0], call[3]])).toEqual([['model', 'manual'], ['mcp_server', 'manual'], ['skill', 'manual']]);
    expect(addConsoleLog).toHaveBeenCalledTimes(logs);
    expect(dialog).toHaveBeenCalledTimes(alerts);
  });
});

describe('restore', () => {
  const old = server({ id: 'old' });
  beforeEach(() => {
    actions.history = [{ id: 's1', kind: 'mcp_server', dateStr: 'then', modelCount: 1, sizeBytes: 1, description: 'd', timestamp: 1 }];
    actions.readSnapshot.mockResolvedValue([old]);
  });
  const restore = async () => {
    fireEvent.click(screen.getByText('settings.history.restore'));
    await act(async () => { await dialog.mock.calls[0][0].onConfirm(); });
  };

  it('saves the current list, replaces only that list and makes the next sync a full one', async () => {
    const { lists } = mount();
    await restore();
    expect(actions.snapshotList).toHaveBeenCalledWith('mcp_server', lists.mcp_server.items, expect.any(String), 'restore', 's1');
    expect(lists.mcp_server.replace.mock.calls[0][0].map((s: { id: string }) => s.id)).toEqual(['old']);
    expect(lists.model.replace).not.toHaveBeenCalled();
    expect(clearSyncCursors).toHaveBeenCalledOnce();
  });

  it('asks before it goes on when the current list cannot be saved', async () => {
    actions.snapshotList.mockResolvedValue(false);
    const { lists } = mount();
    await restore();
    expect(lists.mcp_server.replace).not.toHaveBeenCalled();
    act(() => dialog.mock.calls[1][0].onConfirm());
    expect(lists.mcp_server.replace).toHaveBeenCalledOnce();
  });

  it('changes nothing when the snapshot cannot be read', async () => {
    actions.readSnapshot.mockResolvedValue(null);
    const { lists } = mount();
    await restore();
    expect(lists.mcp_server.replace).not.toHaveBeenCalled();
    expect(clearSyncCursors).not.toHaveBeenCalled();
  });

  it('waits for a running sync', () => {
    mount(true);
    expect((screen.getByText('settings.history.restore').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });
});
