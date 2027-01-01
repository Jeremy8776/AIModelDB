/**
 * Main table for the active entity tab. What stands there instead of a table (no records, no
 * matches, the first sync) is the same rule on every tab: see EntityView.
 */
import { useTranslation } from 'react-i18next';
import { ErrorBoundary } from '../ErrorBoundary';
import { SyncErrorBanner } from '../SyncErrorBanner';
import { NoMatches } from '../NoMatches';
import { ModelTable } from '../table/ModelTable';
import { EntityView } from '../views/EntityView';
import { MCPTable } from '../views/MCPTable';
import { SkillsTable } from '../views/SkillsTable';
import { McpListState } from '../../hooks/useMcpListState';
import { SkillListState } from '../../hooks/useSkillListState';
import { hasActiveFilters } from '../../hooks/useUIState';
import type { CrossEntityCounts } from '../../utils/searchMatch';
import { textWithoutTurnedOff, withoutTurnedOff } from '../../services/sync/sourceError';
import { RegistrySearch } from '../views/RegistrySearch';
import { knownIds } from '../../utils/recordIds';
import { ActiveEntity, DashboardController, McpStore, SkillStore } from './types';

interface EntityContentProps {
  activeEntity: ActiveEntity;
  controller: DashboardController;
  mcp: McpStore;
  skills: SkillStore;
  mcpList: McpListState;
  skillList: SkillListState;
  /** What the search finds in each tab. */
  matchCounts: CrossEntityCounts;
  /** Replaces "no match for the filters" while the "What is new" view is open. */
  emptyMessage?: string;
  /** Global sync (all three entity types). */
  handleSync: () => void;
}

export function EntityContent({ activeEntity, controller, mcp, skills, mcpList, skillList, matchCounts, emptyMessage, handleSync }: EntityContentProps) {
  const { theme, modalState, settings, saveSettings } = controller;
  const { t } = useTranslation();
  const searching = controller.searchQuery.length > 0;
  /** The same ways out on every tab: another tab, no search, no filters. */
  const wayOut = (hasFilters: boolean, clearFilters: () => void) => ({
    matchCounts: searching ? matchCounts : undefined,
    onClearSearch: searching ? () => controller.uiState.setQuery('') : undefined,
    onClearFilters: hasFilters ? clearFilters : undefined,
  });
  const turnOffIn = (field: 'dataSources' | 'mcpSources' | 'skillSources') => (id: string) => {
    void saveSettings(current => ({ [field]: { ...current[field], [id]: false } }));
  };
  const getData = { onSyncAll: handleSync, onImportCustom: () => modalState.setShowImport(true) };
  /** The MCP and Skills hooks keep the failures of a sync as one text. */
  const failedSources = (message: string | null, isSyncing: boolean, field: 'mcpSources' | 'skillSources') => message
    ? <SyncErrorBanner message={message} theme={theme} onRetry={handleSync} isSyncing={isSyncing} onTurnOff={turnOffIn(field)} />
    : undefined;

  if (activeEntity === 'models') {
    const { syncState, filtered, models, visibleItems, uiState, hasMore, sentinelRef, totalCount, selection, modelSort, unknownCount } = controller;
    const sourceErrors = withoutTurnedOff(syncState.sourceErrors, settings.dataSources);
    return (
      <ErrorBoundary name="Model Table">
        <EntityView
          {...getData}
          banner={sourceErrors.length > 0
            ? <SyncErrorBanner errors={sourceErrors} theme={theme} onRetry={handleSync} isSyncing={syncState.isSyncing} onTurnOff={turnOffIn('dataSources')} />
            : undefined}
          isBusy={syncState.isSyncing}
          total={models.length}
          shown={filtered.length}
          empty={{
            title: t('emptyState.noModelsTitle', { defaultValue: 'No models in the local database' }),
            description: t('emptyState.noModelsDesc', { defaultValue: 'Use Sync All to refresh every enabled source, or import custom data when you want to manage this section manually.' }),
          }}
          noMatches={(
            <NoMatches
              message={emptyMessage ?? t('emptyState.noMatch', { defaultValue: 'No models match the current filters.' })}
              note={unknownCount > 0 ? t('emptyState.unknownNote', { defaultValue: '{{total}} models were left out because the value is not known.', total: unknownCount.toLocaleString() }) : undefined}
              {...wayOut(hasActiveFilters(uiState.filters), uiState.clearFilters)}
            />
          )}
        >
          <ModelTable
            rows={visibleItems}
            sort={modelSort}
            selection={selection}
            activeId={uiState.open?.id ?? null}
            onOpen={uiState.toggleOpen}
            theme={theme}
            hasMore={hasMore && uiState.pageSize === null}
            sentinelRef={sentinelRef}
            totalCount={totalCount}
          />
        </EntityView>
      </ErrorBoundary>
    );
  }

  if (activeEntity === 'mcp') {
    const isStored = (id: string) => mcp.servers.some(server => knownIds(server).includes(id));
    return (
      <ErrorBoundary name="MCP Table">
        <RegistrySearch query={controller.searchQuery} isStored={isStored} onAdd={server => mcp.mergeServers([server])} />
        <EntityView
          {...getData}
          banner={failedSources(textWithoutTurnedOff(mcp.meta.lastError, settings.mcpSources), mcp.isSyncing, 'mcpSources')}
          isBusy={mcp.isSyncing || mcp.isLoading}
          total={mcp.servers.length}
          shown={mcpList.filtered.length}
          empty={{
            title: t('mcp.empty.title', { defaultValue: 'No MCP servers in the local database' }),
            description: t('mcp.empty.desc', { defaultValue: 'Use Sync All to refresh every enabled source, or import custom data when you want to manage this section manually.' }),
          }}
          noMatches={(
            <NoMatches
              message={emptyMessage ?? t('mcp.empty.noMatches', { defaultValue: 'No MCP servers match the current filters.' })}
              {...wayOut(mcpList.hasFilters, mcpList.clearFilters)}
            />
          )}
        >
          <MCPTable
            rows={mcpList.pageItems}
            sort={mcpList.sort}
            selection={mcpList.selection}
            activeId={mcpList.openRecord?.id ?? null}
            onOpen={mcpList.toggleOpen}
            theme={theme}
          />
        </EntityView>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary name="Skills Table">
      <EntityView
        {...getData}
        banner={failedSources(textWithoutTurnedOff(skills.meta.lastError, settings.skillSources), skills.isSyncing, 'skillSources')}
        isBusy={skills.isSyncing || skills.isLoading}
        total={skills.skills.length}
        shown={skillList.filtered.length}
        empty={{
          title: t('skills.empty.title', { defaultValue: 'No skills in the local database' }),
          description: t('skills.empty.desc', { defaultValue: 'Use Sync All to refresh every enabled source, or import custom data when you want to manage this section manually.' }),
        }}
        noMatches={(
          <NoMatches
            message={emptyMessage ?? t('skills.empty.noMatches', { defaultValue: 'No skills match the current filters.' })}
            {...wayOut(skillList.hasFilters, skillList.clearFilters)}
          />
        )}
      >
        <SkillsTable
          rows={skillList.pageItems}
          sort={skillList.sort}
          selection={skillList.selection}
          activeId={skillList.openRecord?.id ?? null}
          onOpen={skillList.toggleOpen}
          theme={theme}
        />
      </EntityView>
    </ErrorBoundary>
  );
}
