/**
 * Toolbar row for the active entity tab: sync progress, last sync time and
 * pagination for that tab's list. Export, delete and validate act on the
 * whole database, so they are the same on every tab.
 */
import { useTranslation } from 'react-i18next';
import { Toolbar } from '../layout/Toolbar';
import { isHostedBuild } from '../../utils/hosted';
import { McpListState } from '../../hooks/useMcpListState';
import { SkillListState } from '../../hooks/useSkillListState';
import { ActiveEntity, DashboardController, McpStore, SkillStore } from './types';

interface EntityToolbarProps {
  activeEntity: ActiveEntity;
  controller: DashboardController;
  mcp: McpStore;
  skills: SkillStore;
  mcpList: McpListState;
  skillList: SkillListState;
  handleGlobalExport: () => void;
  handleGlobalDeleteDatabase: () => void;
}

export function EntityToolbar({ activeEntity, controller, mcp, skills, mcpList, skillList, handleGlobalExport, handleGlobalDeleteDatabase }: EntityToolbarProps) {
  const { t } = useTranslation();
  const { theme } = controller;
  // No validation in the hosted offline build: without a handler the Toolbar hides the button.
  const validateModels = isHostedBuild() ? undefined : controller.validateModels;

  if (activeEntity === 'models') {
    const { syncState, isSaving, persistedLastSync, uiState, setPage, page, totalPages, models } = controller;
    return (
      <Toolbar
        isSyncing={syncState.isSyncing || isSaving}
        syncProgress={syncState.syncProgress}
        lastSync={syncState.lastSync ?? persistedLastSync}
        pageSize={uiState.pageSize}
        onPageSizeChange={(size) => {
          uiState.setPageSize(size);
          setPage(1);
        }}
        page={page}
        totalPages={totalPages}
        onPageChange={setPage}
        itemCount={t('toolbar.modelTotal', { defaultValue: '{{total}} models', total: models.length.toLocaleString() })}
        onExport={handleGlobalExport}
        onDeleteDatabase={handleGlobalDeleteDatabase}
        onValidateModels={validateModels}
        theme={theme}
      />
    );
  }

  if (activeEntity === 'mcp') {
    const { mcpPageSize, setMcpPageSize, mcpPage, setMcpPage, mcpTotalPages } = mcpList;
    return (
      <Toolbar
        isSyncing={mcp.isSyncing}
        syncProgress={mcp.syncProgress
          ? { current: mcp.syncProgress.page, total: 0, source: mcp.syncProgress.source, statusMessage: t('toolbar.fetched', { defaultValue: '{{total}} fetched', total: mcp.syncProgress.fetched.toLocaleString() }) }
          : null}
        lastSync={mcp.meta.lastSync}
        pageSize={mcpPageSize}
        onPageSizeChange={(size) => {
          setMcpPageSize(size);
          setMcpPage(1);
        }}
        page={mcpPage}
        totalPages={mcpTotalPages}
        onPageChange={setMcpPage}
        itemCount={t('toolbar.serverTotal', { defaultValue: '{{total}} servers', total: mcp.servers.length.toLocaleString() })}
        onExport={handleGlobalExport}
        onDeleteDatabase={handleGlobalDeleteDatabase}
        onValidateModels={validateModels}
        theme={theme}
      />
    );
  }

  const { skillPageSize, setSkillPageSize, skillPage, setSkillPage, skillTotalPages } = skillList;
  return (
    <Toolbar
      isSyncing={skills.isSyncing}
      syncProgress={skills.syncProgress
        ? { current: skills.syncProgress.page, total: 0, source: skills.syncProgress.source, statusMessage: t('toolbar.fetched', { defaultValue: '{{total}} fetched', total: skills.syncProgress.fetched.toLocaleString() }) }
        : null}
      lastSync={skills.meta.lastSync}
      pageSize={skillPageSize}
      onPageSizeChange={(size) => {
        setSkillPageSize(size);
        setSkillPage(1);
      }}
      page={skillPage}
      totalPages={skillTotalPages}
      onPageChange={setSkillPage}
      itemCount={t('toolbar.skillTotal', { defaultValue: '{{total}} skills', total: skills.skills.length.toLocaleString() })}
      onExport={handleGlobalExport}
      onDeleteDatabase={handleGlobalDeleteDatabase}
      onValidateModels={validateModels}
      theme={theme}
    />
  );
}
