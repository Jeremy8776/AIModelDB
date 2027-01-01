/**
 * The Header "Sync" button: one click refreshes Models, MCP servers and
 * Skills together, then shows one summary toast when all three have finished.
 *
 * How the toast is timed: a sync start records the row counts. The effect
 * waits until it has seen "syncing" at least once and then "not syncing",
 * reports the difference, and clears the record. Without a recorded start
 * (a sync started elsewhere) no toast is shown.
 *
 * Each entity only syncs the sources enabled in Settings, and each hook
 * guards its own in-flight state, so clicking again mid-sync is a no-op.
 *
 * `R` does the same as the button. "Sync now" in Settings, "Get the data" on the welcome page and
 * the end of the setup wizard use `syncNow`, which never opens the wizard.
 *
 * With an empty database the button opens the setup wizard. MCP and Skills then
 * wait until it closes, because the user may switch their sources off in it.
 *
 * Cancel stops all three. What they already merged stays, and no toast is shown.
 */
import { useEffect, useRef, useState } from 'react';
import type { useDashboardController } from './useDashboardController';
import type { useMCPServers } from './useMCPServers';
import type { useSkills } from './useSkills';
import { noteCancelled } from '../services/recordHistory';
import { cancelModelSync } from '../services/sync/syncSession';
import { isHostedBuild } from '../utils/hosted';

type Controller = ReturnType<typeof useDashboardController>;

export function useGlobalSync(
  controller: Controller,
  mcp: ReturnType<typeof useMCPServers>,
  skills: ReturnType<typeof useSkills>,
) {
  const { models, syncState, isSaving, lastMergeStats, modalState, handleSyncWithApiCheck, syncAll } = controller;
  const globalSyncStartCounts = useRef<{ models: number; mcp: number; skills: number } | null>(null);
  const globalSyncWasSyncing = useRef(false);
  /** An MCP and Skills sync was asked for and has not started yet. */
  const [entitySyncWaiting, setEntitySyncWaiting] = useState(false);

  const anyGlobalSyncing = syncState.isSyncing || mcp.isSyncing || skills.isSyncing || isSaving;

  useEffect(() => {
    if (!globalSyncStartCounts.current) return;
    if (anyGlobalSyncing) {
      globalSyncWasSyncing.current = true;
      return;
    }
    if (!globalSyncWasSyncing.current) return;

    const startedWith = globalSyncStartCounts.current;
    const modelsAdded = Math.max(0, models.length - startedWith.models);
    const mcpAdded = Math.max(0, mcp.servers.length - startedWith.mcp);
    const skillsAdded = Math.max(0, skills.skills.length - startedWith.skills);

    modalState.setImportToast({
      scope: 'sync',
      found: models.length,
      added: modelsAdded + mcpAdded + skillsAdded,
      updated: lastMergeStats?.updated || 0,
      flagged: syncState.syncSummary?.flagged || 0,
      duplicates: (lastMergeStats?.duplicates || 0) + (syncState.syncSummary?.duplicates || 0),
      entityBreakdown: {
        models: models.length,
        mcp: mcp.servers.length,
        skills: skills.skills.length,
      },
    });
    globalSyncStartCounts.current = null;
    globalSyncWasSyncing.current = false;
  }, [
    anyGlobalSyncing,
    models.length,
    mcp.servers.length,
    skills.skills.length,
    lastMergeStats,
    syncState.syncSummary,
    modalState,
  ]);

  // Started from an effect, so that both use the settings as they are once the wizard has closed.
  const { showOnboarding } = modalState;
  useEffect(() => {
    if (!entitySyncWaiting || showOnboarding) return;
    setEntitySyncWaiting(false);
    mcp.syncAll();                     // MCP servers (every enabled source)
    skills.syncAll();                  // Skills (every enabled source)
  }, [entitySyncWaiting, showOnboarding, mcp, skills]);

  const recordSyncStart = () => {
    globalSyncStartCounts.current = {
      models: models.length,
      mcp: mcp.servers.length,
      skills: skills.skills.length,
    };
    globalSyncWasSyncing.current = false;
  };

  /** Global sync. Models may open the setup wizard instead when the database is empty. */
  const handleSync = () => {
    if (anyGlobalSyncing || isHostedBuild()) return; // `R` also gets here during a sync
    recordSyncStart();
    handleSyncWithApiCheck();          // Models (full sync; may open the wizard)
    setEntitySyncWaiting(true);        // MCP and Skills, at once or when the wizard closes
  };

  /** All three lists, with the sources as they are set. MCP and Skills wait until an open wizard has closed. */
  const syncNow = () => {
    if (anyGlobalSyncing || isHostedBuild()) return;
    recordSyncStart();
    syncAll(true);
    setEntitySyncWaiting(true);
  };

  /**
   * "Full sync and fill gaps" (Validate dialog): same as handleSync, but every
   * source is re-pulled in full so it can fill blanks left by earlier syncs.
   */
  const handleFullSync = () => {
    recordSyncStart();
    syncAll(true, { fullRefresh: true });
    mcp.syncAll({ fullRefresh: true });
    skills.syncAll();                  // Skills have no cursors: always a full pull
  };

  const handleCancelSync = () => {
    setEntitySyncWaiting(false);
    globalSyncStartCounts.current = null;
    globalSyncWasSyncing.current = false;
    noteCancelled();
    cancelModelSync();
    mcp.cancelSync();
    skills.cancelSync();
  };

  // Saving also counts as busy, but it cannot be cancelled.
  const canCancelSync = syncState.isSyncing || mcp.isSyncing || skills.isSyncing;

  return { anyGlobalSyncing, handleSync, syncNow, handleFullSync, canCancelSync, handleCancelSync };
}
