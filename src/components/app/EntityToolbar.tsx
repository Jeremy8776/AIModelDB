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
        totalItems={models.length}
        itemLabel={t('entityTabs.models', { defaultValue: 'models' }).toLowerCase()}
        onExport={handleGlobalExport}
        onDeleteDatabase={handleGlobalDeleteDatabase}
        onValidateModels={validateModels}
        theme={theme}
        hasDetailOpen={!!uiState.open}
      />
    );
  }

  if (activeEntity === 'mcp') {
    const { mcpPageSize, setMcpPageSize, mcpPage, setMcpPage, mcpTotalPages, mcpSelected } = mcpList;
    return (
      <Toolbar
        isSyncing={mcp.isSyncing}
        syncProgress={mcp.syncProgress
          ? { current: mcp.syncProgress.page, total: 0, source: mcp.syncProgress.source, statusMessage: `${mcp.syncProgress.fetched.toLocaleString()} fetched` }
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
        totalItems={mcp.servers.length}
        itemLabel="servers"
        onExport={handleGlobalExport}
        onDeleteDatabase={handleGlobalDeleteDatabase}
        onValidateModels={validateModels}
        theme={theme}
        hasDetailOpen={!!mcpSelected}
      />
    );
  }

  const { skillPageSize, setSkillPageSize, skillPage, setSkillPage, skillTotalPages, skillSelected } = skillList;
  return (
    <Toolbar
      isSyncing={skills.isSyncing}
      syncProgress={skills.syncProgress
        ? { current: skills.syncProgress.page, total: 0, source: skills.syncProgress.source, statusMessage: `${skills.syncProgress.fetched.toLocaleString()} fetched` }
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
      totalItems={skills.skills.length}
      itemLabel="skills"
      onExport={handleGlobalExport}
      onDeleteDatabase={handleGlobalDeleteDatabase}
      onValidateModels={validateModels}
      theme={theme}
      hasDetailOpen={!!skillSelected}
    />
  );
}
