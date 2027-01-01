import { useCallback, useEffect, useRef, useState } from 'react';
import { MCPServer } from '../types';
import { MCP_SOURCES } from '../services/sources/entitySources';
import { noteConfirmed } from '../services/recordHistory';
import { mcpSourceJobs } from '../services/sync/mcpSourceJobs';
import { runEntitySources, type EntitySyncProgress } from '../services/sync/runEntitySources';
import { useSettings } from '../context/SettingsContext';
import { appendMCPServers, mergeMCPRecords, restoreMCPServers } from '../utils/entityMerge';
import { withoutDeleted } from '../utils/mcpStatus';
import { insertById } from '../utils/recordEdits';
import { useBatchedMerge, useEntityList } from './useEntityStore';
import { useIgnoreList } from './useIgnoreList';
import { useListBackup } from './useBackup';
import { safeText } from '../i18n/safeText';
import { isHostedBuild } from '../utils/hosted';

const STORAGE_KEY = 'aiModelDB_mcpServers';
const META_KEY = 'aiModelDB_mcpMeta';

interface MCPMeta {
    lastSync: string | null;
    lastError?: string | null;
}

/**
 * Per-tab controller for the MCP Servers entity. Mirrors the Models stack's
 * separation of concerns (state + persistence + sync + user-edit protection)
 * but with much less surface area for the Phase 2 MVP. Will grow as more
 * fetchers and filter primitives land.
 *
 * Persistence: localStorage under `aiModelDB_mcpServers` (separate from
 * the models store) plus a small meta blob for sync timestamps.
 */
export function useMCPServers() {
    const { settings } = useSettings();
    const { items: servers, setItems: setServersState, isLoading, persistError, loadError, startEmpty } = useEntityList<MCPServer>(STORAGE_KEY, restoreMCPServers);
    const { ignore, restore, withoutIgnored } = useIgnoreList('ignoredMcpServers');

    const [meta, setMetaState] = useState<MCPMeta>(() => {
        try {
            const raw = localStorage.getItem(META_KEY);
            if (raw) return JSON.parse(raw) as MCPMeta;
        } catch { /* fall through */ }
        return { lastSync: null };
    });

    const backUp = useListBackup('mcp_server');
    const [isSyncing, setIsSyncing] = useState(false);
    const [syncProgress, setSyncProgress] = useState<EntitySyncProgress | null>(null);
    const abortRef = useRef<AbortController | null>(null);

    useEffect(() => {
        try {
            localStorage.setItem(META_KEY, JSON.stringify(meta));
        } catch { /* non-fatal */ }
    }, [meta]);

    /**
     * Merge incoming servers with existing list. Identity = MCPServer.id.
     * User flags (isFavorite, editedFields) on the existing record always
     * win — mirrors the V3 strategy from the Models merge.
     * Servers the user deleted are left out, also when that happens mid-sync.
     */
    const { enqueue: enqueueServers, flush: flushServers } = useBatchedMerge<MCPServer>(
        setServersState,
        (existing, incoming) => appendMCPServers(existing, withoutIgnored(incoming))
    );

    const mergeServers = useCallback((incoming: MCPServer[]) => {
        noteConfirmed('mcp', incoming);
        enqueueServers(incoming);
    }, [enqueueServers]);

    /** Manual import: the user asked for these, also when they deleted one of them before. */
    const importServers = useCallback((incoming: MCPServer[]) => {
        restore(incoming);
        setServersState(prev => appendMCPServers(prev, incoming));
    }, [restore, setServersState]);

    /** Runs every MCP source that is switched on. See runEntitySources for the order and the limits. */
    const syncAll = useCallback(async (syncOptions?: { fullRefresh?: boolean }) => {
        if (isSyncing || isHostedBuild()) return; // offline web build: no sync
        // `=== true` because this is also used as a click handler (event argument).
        const fullRefresh = syncOptions?.fullRefresh === true || settings.incrementalSync === false;
        setIsSyncing(true);

        const controller = new AbortController();
        abortRef.current = controller;
        const { signal } = controller;
        try {
            if (!await backUp(servers, safeText('settings.history.beforeSync', 'Backup before a sync'), signal)) return;
            const errors = await runEntitySources<MCPServer>({
                jobs: mcpSourceJobs({
                    stored: servers, fullRefresh, signal,
                    gitHubToken: settings.gitHubToken || undefined,
                    glamaApiKey: settings.glamaApiKey || undefined,
                    onDeleted: ids => setServersState(prev => withoutDeleted(prev, ids)),
                }),
                catalog: MCP_SOURCES,
                switches: settings.mcpSources || {},
                signal,
                onRecords: mergeServers,
                onSourceDone: flushServers,
                onProgress: setSyncProgress,
            });
            setMetaState(prev => ({
                ...prev,
                lastSync: new Date().toISOString(),
                lastError: errors.length > 0 ? errors.join(' · ') : null,
            }));
        } finally {
            setIsSyncing(false);
            setSyncProgress(null);
            abortRef.current = null;
        }
    }, [isSyncing, servers, backUp, mergeServers, flushServers, setServersState, settings.mcpSources, settings.gitHubToken, settings.glamaApiKey, settings.incrementalSync]);

    const cancelSync = useCallback(() => {
        if (abortRef.current) abortRef.current.abort();
    }, []);

    const toggleFavorite = useCallback((id: string) => {
        setServersState(prev =>
            prev.map(s => (s.id === id ? { ...s, isFavorite: !s.isFavorite } : s))
        );
    }, [setServersState]);

    const deleteServer = useCallback((id: string) => {
        ignore([servers.find(s => s.id === id) ?? { id }]);
        setServersState(prev => prev.filter(s => s.id !== id));
    }, [ignore, servers, setServersState]);

    /** Undo for `deleteServer`: puts the record back and lets syncs update it again. */
    const restoreServer = useCallback((server: MCPServer) => {
        restore([server]);
        setServersState(prev => insertById(prev, [server], mergeMCPRecords));
    }, [restore, setServersState]);

    const clearAll = useCallback(() => {
        setServersState([]);
        setMetaState({ lastSync: null });
    }, [setServersState]);

    /**
     * Export the current MCP server cache as a JSON download. Mirrors the
     * Models export affordance so the shared Toolbar's Export button works
     * on the MCP tab too.
     */
    const exportServers = useCallback(() => {
        try {
            const blob = new Blob([JSON.stringify(servers, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `mcp-servers-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error('[MCP] Export failed:', e);
        }
    }, [servers]);

    return {
        servers,
        isLoading,
        persistError,
        loadError,
        startEmpty,
        meta,
        isSyncing,
        syncProgress,
        syncAll,
        cancelSync,
        toggleFavorite,
        deleteServer,
        restoreServer,
        clearAll,
        exportServers,
        mergeServers: importServers,
        /** Replaces the list in one step (agent writes over MCP, already merged). */
        setServers: setServersState,
    };
}
