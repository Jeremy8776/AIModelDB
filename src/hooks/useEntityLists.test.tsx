/** Deletes, undo and imports of MCP servers and skills against a sync, and the registry cursor. */
import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server, skill } from '../services/mcp/agentFixtures.test-utils';
import type { MCPServer, Skill } from '../types';

type Page<T> = { onPage: (records: T[], page: number) => void; abortSignal: AbortSignal };
const registry = vi.hoisted(() => ({ pullOfficialRegistry: vi.fn() }));
const npm = vi.hoisted(() => ({ fetchMCPServersFromNpm: vi.fn() }));
const market = vi.hoisted(() => ({ fetchOfficialPluginsMarketplace: vi.fn() }));
const cursor = vi.hoisted(() => ({ commitSourceSync: vi.fn(), planSourceSync: vi.fn(() => ({ mode: 'full', cutoffIso: null })) }));
vi.mock('../services/api/fetchers/mcp/registry-pull', () => registry);
vi.mock('../services/api/fetchers/mcp/npm-registry', () => npm);
vi.mock('../services/api/fetchers/skills/plugins-marketplace', () => market);
vi.mock('../services/sync/syncCursor', () => cursor);
const backup = vi.hoisted(() => ({ takeSnapshot: vi.fn(async () => 'id') }));
vi.mock('../services/storage/snapshots', () => backup);

import { settingsWrapper } from './settings.test-utils';
import { useMCPServers } from './useMCPServers';
import { useSkills } from './useSkills';
import { MCP_SOURCES, SKILL_SOURCES } from '../services/sources/entitySources';
import { clearEntityList } from '../services/storage/entityStorage';

/** What the registry fetcher returns after a pull that worked. */
const pull = (over: { complete?: boolean; warnings?: string[] } = {}) => ({ deleted: [], complete: true, warnings: [], ...over });
const one = server({ id: 'one', name: 'one', repository: null as never });
const two = server({ id: 'two', name: 'two', repository: null as never });

/** No other source may run: they would use the network. */
const ONLY_TWO_SOURCES = Object.fromEntries(MCP_SOURCES.map(s => [s.key, s.key === 'mcp-registry' || s.key === 'packages']));

beforeEach(async () => {
    vi.clearAllMocks();
    await clearEntityList('aiModelDB_mcpServers');
    await clearEntityList('aiModelDB_skills');
    registry.pullOfficialRegistry.mockImplementation(async ({ onPage }: Page<MCPServer>) => { onPage([one, two], 0); return pull(); });
    npm.fetchMCPServersFromNpm.mockResolvedValue([]);
    market.fetchOfficialPluginsMarketplace.mockImplementation(async ({ onPage }: Page<Skill>) => { onPage([skill({ id: 's1' }), skill({ id: 's2', name: 'other' })], 0); });
});

describe('useMCPServers', () => {
    async function mount(ignoredMcpServers: string[] = []) {
        const { Wrapper, live } = settingsWrapper({ ignoredMcpServers, mcpSources: ONLY_TWO_SOURCES });
        const { result } = renderHook(() => useMCPServers(), { wrapper: Wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        return { result, live, ids: () => result.current.servers.map(s => s.id) };
    }

    it('does not bring a deleted server back, until the user undoes the delete', async () => {
        const { result, live, ids } = await mount();
        await act(() => result.current.syncAll());
        expect(ids()).toEqual(['one', 'two']);
        const removed = result.current.servers[0];
        await act(async () => result.current.deleteServers([one]));
        expect(live.current.ignoredMcpServers).toEqual(['one']);
        await act(() => result.current.syncAll());
        expect(ids()).toEqual(['two']);
        await act(async () => result.current.restoreServers([removed]));
        expect(ids()).toEqual(['two', 'one']);
        expect(live.current.ignoredMcpServers).toEqual([]);
    });

    it('leaves out a server that is deleted while its page waits to be merged', async () => {
        const { result, ids } = await mount();
        registry.pullOfficialRegistry.mockImplementation(async ({ onPage }: Page<MCPServer>) => {
            onPage([one, two], 0);
            result.current.deleteServers([two]);
            return pull();
        });
        await act(() => result.current.syncAll());
        expect(ids()).toEqual(['one']);
    });

    it('takes an imported server even when it was deleted before', async () => {
        const { result, live, ids } = await mount(['one']);
        await act(async () => result.current.mergeServers([one]));
        expect(ids()).toEqual(['one']);
        expect(live.current.ignoredMcpServers).toEqual([]);
    });

    it('saves the list to History before a sync, and does not start when that fails and the user says no', async () => {
        const { result } = await mount();
        await act(() => result.current.syncAll());
        expect(backup.takeSnapshot).not.toHaveBeenCalled(); // an empty list has nothing to lose
        await act(() => result.current.syncAll());
        expect(backup.takeSnapshot).toHaveBeenCalledWith('mcp_server', expect.arrayContaining([expect.objectContaining({ id: 'one' })]), expect.objectContaining({ origin: 'sync' }));

        vi.spyOn(console, 'error').mockImplementation(() => { });
        backup.takeSnapshot.mockRejectedValueOnce(new Error('disk full'));
        registry.pullOfficialRegistry.mockClear();
        let done = false;
        act(() => { void result.current.syncAll().then(() => { done = true; }); });
        await waitFor(() => expect(result.current.isSyncing).toBe(true));
        await act(async () => { result.current.cancelSync(); });
        await waitFor(() => expect(done).toBe(true));
        expect(registry.pullOfficialRegistry).not.toHaveBeenCalled();
        expect(result.current.isSyncing).toBe(false);
    });

    it('moves the registry cursor only after a complete pull', async () => {
        const { result } = await mount();
        registry.pullOfficialRegistry.mockResolvedValueOnce(pull({ complete: false, warnings: ['The list is not complete.'] }));
        await act(() => result.current.syncAll());
        expect(cursor.commitSourceSync).not.toHaveBeenCalled();
        expect(result.current.meta.lastError).toBe('mcp-registry: The list is not complete.');
        registry.pullOfficialRegistry.mockResolvedValueOnce(pull());
        await act(() => result.current.syncAll());
        expect(cursor.commitSourceSync).toHaveBeenCalledTimes(1);
        expect(result.current.meta.lastError).toBeNull();
    });

    it('says in the sync summary which source got only part of its list', async () => {
        const { result, ids } = await mount();
        registry.pullOfficialRegistry.mockImplementation(async ({ onPage }: Page<MCPServer>) => {
            onPage([one], 0);
            return pull({ complete: false, warnings: ['stopped early'] });
        });
        npm.fetchMCPServersFromNpm.mockImplementation(async ({ onWarning }: { onWarning: (m: string) => void }) => { onWarning('1 of 3 searches failed'); return [two]; });
        await act(() => result.current.syncAll());
        expect(ids()).toEqual(['one', 'two']);
        expect(result.current.meta.lastError).toBe('mcp-registry: stopped early · packages: 1 of 3 searches failed');
    });
});

describe('useSkills', () => {
    it('does not bring a deleted skill back, until the user undoes the delete', async () => {
        const skillSources = Object.fromEntries(SKILL_SOURCES.map(s => [s.key, s.key === 'claude-plugins-official']));
        const { Wrapper, live } = settingsWrapper({ skillSources });
        const { result } = renderHook(() => useSkills(), { wrapper: Wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await act(() => result.current.syncAll());
        const removed = result.current.skills[0];
        await act(async () => result.current.deleteSkills([removed]));
        await act(() => result.current.syncAll());
        expect(result.current.skills.map(s => s.id)).toEqual(['s2']);
        expect(live.current.ignoredSkills).toEqual(['s1']);
        await act(async () => result.current.restoreSkills([removed]));
        expect(result.current.skills.map(s => s.id)).toEqual(['s2', 's1']);
        expect(live.current.ignoredSkills).toEqual([]);
    });
});
