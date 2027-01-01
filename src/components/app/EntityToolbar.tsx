/**
 * Toolbar row for the active entity tab: sync progress, last sync time, order and pagination
 * of that tab's list. Export and validate act on the whole database, so they are the same on
 * every tab.
 */
import { useTranslation } from 'react-i18next';
import { Toolbar, type ToolbarProps } from '../layout/Toolbar';
import { SortMenu, type SortMenuProps } from '../layout/SortMenu';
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
}

type ListProps = Omit<ToolbarProps, 'onExport' | 'onValidateModels' | 'sortMenu'>;

export function EntityToolbar({ activeEntity, controller, mcp, skills, mcpList, skillList, handleGlobalExport }: EntityToolbarProps) {
  const { t } = useTranslation();

  const fetched = (progress: McpStore['syncProgress'] | SkillStore['syncProgress']): ToolbarProps['syncProgress'] => progress && {
    current: progress.current,
    total: progress.total,
    source: progress.source,
    statusMessage: t('toolbar.fetched', { defaultValue: '{{total}} fetched', total: progress.fetched.toLocaleString() }),
  };

  const list: ListProps = {
    models: () => {
      const { syncState, isSaving, persistedLastSync, uiState, setPage, page, totalPages, models, filtered, unknownCount } = controller;
      const total = models.length.toLocaleString();
      return {
        isSyncing: syncState.isSyncing || isSaving,
        syncProgress: syncState.syncProgress,
        lastSync: syncState.lastSync ?? persistedLastSync,
        pageSize: uiState.pageSize,
        onPageSizeChange: (size: number | null) => { uiState.setPageSize(size); setPage(1); },
        page,
        totalPages,
        onPageChange: setPage,
        itemCount: filtered.length === models.length
          ? t('toolbar.modelTotal', { defaultValue: '{{total}} models', total })
          : t('toolbar.modelsShown', { defaultValue: '{{shown}} of {{total}} models', shown: filtered.length.toLocaleString(), total }),
        itemNote: unknownCount > 0 ? t('toolbar.unknownLeftOut', { defaultValue: '{{total}} left out: no value known', total: unknownCount.toLocaleString() }) : undefined,
      };
    },
    mcp: () => ({
      isSyncing: mcp.isSyncing,
      syncProgress: fetched(mcp.syncProgress),
      lastSync: mcp.meta.lastSync,
      pageSize: mcpList.mcpPageSize,
      onPageSizeChange: mcpList.setMcpPageSize,
      page: mcpList.mcpPage,
      totalPages: mcpList.mcpTotalPages,
      onPageChange: mcpList.setMcpPage,
      itemCount: t('toolbar.serverTotal', { defaultValue: '{{total}} servers', total: mcp.servers.length.toLocaleString() }),
    }),
    skills: () => ({
      isSyncing: skills.isSyncing,
      syncProgress: fetched(skills.syncProgress),
      lastSync: skills.meta.lastSync,
      pageSize: skillList.skillPageSize,
      onPageSizeChange: skillList.setSkillPageSize,
      page: skillList.skillPage,
      totalPages: skillList.skillTotalPages,
      onPageChange: skillList.setSkillPage,
      itemCount: t('toolbar.skillTotal', { defaultValue: '{{total}} skills', total: skills.skills.length.toLocaleString() }),
    }),
  }[activeEntity]();

  const sort = { models: controller.modelSort, mcp: mcpList.mcpSort, skills: skillList.skillSort }[activeEntity];

  return (
    <Toolbar
      {...list}
      // The menu only offers keys of the open tab.
      sortMenu={<SortMenu entity={activeEntity} {...sort} onSort={sort.setSort as SortMenuProps['onSort']} />}
      onExport={handleGlobalExport}
      // No validation in the hosted offline build: without a handler the Toolbar hides the button.
      onValidateModels={isHostedBuild() ? undefined : controller.validateModels}
    />
  );
}
