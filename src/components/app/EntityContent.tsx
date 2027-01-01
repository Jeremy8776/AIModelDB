/**
 * Main table for the active entity tab. Models shows skeleton rows during a
 * first sync and an empty state when there is nothing to list; MCP and Skills
 * handle those states inside their own views.
 */
import { useTranslation } from 'react-i18next';
import { ErrorBoundary } from '../ErrorBoundary';
import { SectionEmptyState } from '../SectionEmptyState';
import { SyncErrorBanner } from '../SyncErrorBanner';
import { NoMatches } from '../NoMatches';
import { SkeletonRow } from '../ModelRow';
import { ModelTable } from '../table/ModelTable';
import { MCPView } from '../views/MCPView';
import { SkillsView } from '../views/SkillsView';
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

  if (activeEntity === 'models') {
    const {
      syncState, filtered, models, visibleItems, uiState, hasMore, sentinelRef, displayCount, totalCount,
      selectedIds, handleSelect, handleSelectAll, handleToggleFavorite, handleToggleNSFWFlag, modelSort, unknownCount,
    } = controller;
    const sourceErrors = withoutTurnedOff(syncState.sourceErrors, settings.dataSources);
    return (
      <ErrorBoundary name="Model Table">
        {sourceErrors.length > 0 && (
          <div className="mb-3">
            <SyncErrorBanner
              errors={sourceErrors}
              theme={theme === 'dark' ? 'dark' : 'light'}
              onRetry={handleSync}
              isSyncing={syncState.isSyncing}
              onTurnOff={turnOffIn('dataSources')}
            />
          </div>
        )}
        {syncState.isSyncing && filtered.length === 0 ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)}
          </div>
        ) : models.length === 0 ? (
          <SectionEmptyState
            title={t('emptyState.noModelsTitle', { defaultValue: 'No models in the local database' })}
            description={t('emptyState.noModelsDesc', { defaultValue: 'Use Sync All to refresh every enabled source, or import custom data when you want to manage this section manually.' })}
            onSyncAll={handleSync}
            onImportCustom={() => modalState.setShowImport(true)}
          />
        ) : filtered.length === 0 ? (
          <NoMatches
            message={emptyMessage ?? t('emptyState.noMatch', { defaultValue: 'No models match the current filters.' })}
            note={unknownCount > 0 ? t('emptyState.unknownNote', { defaultValue: '{{total}} models were left out because the value is not known.', total: unknownCount.toLocaleString() }) : undefined}
            {...wayOut(hasActiveFilters(uiState.filters), uiState.clearFilters)}
          />
        ) : (
          <ModelTable
            models={visibleItems}
            sortKey={modelSort.sortKey}
            sortDirection={modelSort.sortDirection}
            onSortChange={modelSort.setSort}
            onModelOpen={(model, element) => {
              if (uiState.open && uiState.open.id === model.id) {
                uiState.setOpen(null);
                uiState.setTriggerElement(null);
              } else {
                uiState.setOpen(model);
                uiState.setTriggerElement(element || null);
              }
            }}
            hasMore={hasMore && uiState.pageSize === null}
            sentinelRef={sentinelRef}
            displayCount={displayCount}
            totalCount={totalCount}
            theme={theme}
            selectedIds={selectedIds}
            onSelect={handleSelect}
            onSelectAll={handleSelectAll}
            activeModelId={uiState.open?.id}
            onToggleFavorite={handleToggleFavorite}
            onToggleNSFWFlag={handleToggleNSFWFlag}
          />
        )}
      </ErrorBoundary>
    );
  }

  if (activeEntity === 'mcp') {
    const { mcpPageItems, mcpSort, mcpSelected, setMcpSelected } = mcpList;
    const isStored = (id: string) => mcp.servers.some(server => knownIds(server).includes(id));
    return (
      <ErrorBoundary name="MCP Table">
        <RegistrySearch query={controller.searchQuery} isStored={isStored} onAdd={server => mcp.mergeServers([server])} />
        <MCPView
          servers={mcpPageItems}
          totalCount={mcp.servers.length}
          isSyncing={mcp.isSyncing || mcp.isLoading}
          lastError={textWithoutTurnedOff(mcp.meta.lastError, settings.mcpSources)}
          onTurnOffSource={turnOffIn('mcpSources')}
          sortKey={mcpSort.sortKey}
          sortDirection={mcpSort.sortDirection}
          onSortChange={mcpSort.setSort}
          noMatches={(
            <NoMatches
              message={emptyMessage ?? t('mcp.empty.noMatches', { defaultValue: 'No MCP servers match the current filters.' })}
              {...wayOut(mcpList.hasMcpFilters, mcpList.clearMcpFilters)}
            />
          )}
          activeServerId={mcpSelected?.id ?? null}
          onOpen={(server) => setMcpSelected(prev => (prev?.id === server.id ? null : server))}
          onToggleFavorite={mcp.toggleFavorite}
          onSyncAll={handleSync}
          onImportCustom={() => modalState.setShowImport(true)}
          theme={theme}
        />
      </ErrorBoundary>
    );
  }

  const { skillPageItems, skillSort, skillSelected, setSkillSelected } = skillList;
  return (
    <ErrorBoundary name="Skills Table">
      <SkillsView
        skills={skillPageItems}
        totalCount={skills.skills.length}
        isSyncing={skills.isSyncing || skills.isLoading}
        lastError={textWithoutTurnedOff(skills.meta.lastError, settings.skillSources)}
        onTurnOffSource={turnOffIn('skillSources')}
        sortKey={skillSort.sortKey}
        sortDirection={skillSort.sortDirection}
        onSortChange={skillSort.setSort}
        noMatches={(
          <NoMatches
            message={emptyMessage ?? t('skills.empty.noMatches', { defaultValue: 'No skills match the current filters.' })}
            {...wayOut(skillList.hasSkillFilters, skillList.clearSkillFilters)}
          />
        )}
        activeSkillId={skillSelected?.id ?? null}
        onOpen={(skill) => setSkillSelected(prev => (prev?.id === skill.id ? null : skill))}
        onToggleFavorite={skills.toggleFavorite}
        onSyncAll={handleSync}
        onImportCustom={() => modalState.setShowImport(true)}
        theme={theme}
      />
    </ErrorBoundary>
  );
}
