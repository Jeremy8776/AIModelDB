/**
 * Main table for the active entity tab. Models shows skeleton rows during a
 * first sync and an empty state when there is nothing to list; MCP and Skills
 * handle those states inside their own views.
 */
import { ErrorBoundary } from '../ErrorBoundary';
import { SectionEmptyState } from '../SectionEmptyState';
import { SyncErrorBanner } from '../SyncErrorBanner';
import { SkeletonRow } from '../ModelRow';
import { ModelTable } from '../table/ModelTable';
import { MCPView } from '../views/MCPView';
import { SkillsView } from '../views/SkillsView';
import { McpListState } from '../../hooks/useMcpListState';
import { SkillListState } from '../../hooks/useSkillListState';
import { ActiveEntity, DashboardController, McpStore, SkillStore } from './types';

interface EntityContentProps {
  activeEntity: ActiveEntity;
  controller: DashboardController;
  mcp: McpStore;
  skills: SkillStore;
  mcpList: McpListState;
  skillList: SkillListState;
  /** Global sync (all three entity types). */
  handleSync: () => void;
}

export function EntityContent({ activeEntity, controller, mcp, skills, mcpList, skillList, handleSync }: EntityContentProps) {
  const { theme, modalState } = controller;

  if (activeEntity === 'models') {
    const {
      syncState, filtered, models, visibleItems, uiState, hasMore, sentinelRef, displayCount, totalCount,
      selectedIds, handleSelect, handleSelectAll, handleToggleFavorite, handleToggleNSFWFlag,
    } = controller;
    return (
      <ErrorBoundary name="Model Table">
        {syncState.sourceErrors.length > 0 && (
          <div className="mb-3">
            <SyncErrorBanner
              errors={syncState.sourceErrors}
              theme={theme === 'dark' ? 'dark' : 'light'}
              onRetry={handleSync}
              isSyncing={syncState.isSyncing}
            />
          </div>
        )}
        {syncState.isSyncing && filtered.length === 0 ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)}
          </div>
        ) : models.length === 0 ? (
          <SectionEmptyState
            title="No models in the local database"
            description="Use Sync All to refresh every enabled source, or import custom data when you want to manage this section manually."
            onSyncAll={handleSync}
            onImportCustom={() => modalState.setShowImport(true)}
          />
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center min-h-[30vh] p-8 text-center">
            <p className="text-sm text-text-secondary">
              No models match the current filters.
            </p>
          </div>
        ) : (
          <ModelTable
            models={visibleItems}
            sortKey={uiState.sortKey}
            sortDirection={uiState.sortDirection}
            onSortChange={(key, direction) => {
              uiState.setSortKey(key);
              uiState.setSortDirection(direction);
            }}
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
    const {
      mcpPageItems, mcpSortKey, mcpSortDirection, setMcpSortKey, setMcpSortDirection,
      mcpSelected, setMcpSelected, mcpSelectedIds, setMcpSelectedIds,
    } = mcpList;
    return (
      <ErrorBoundary name="MCP Table">
        <MCPView
          servers={mcpPageItems}
          totalCount={mcp.servers.length}
          isSyncing={mcp.isSyncing || mcp.isLoading}
          lastError={mcp.meta.lastError}
          sortKey={mcpSortKey}
          sortDirection={mcpSortDirection}
          onSortChange={(key, dir) => {
            setMcpSortKey(key);
            setMcpSortDirection(dir);
          }}
          activeServerId={mcpSelected?.id ?? null}
          onOpen={(server) => setMcpSelected(prev => (prev?.id === server.id ? null : server))}
          onToggleFavorite={mcp.toggleFavorite}
          onSyncAll={handleSync}
          onImportCustom={() => modalState.setShowImport(true)}
          selectedIds={mcpSelectedIds}
          onSelect={(server, selected) => {
            setMcpSelectedIds(prev => {
              const next = new Set(prev);
              if (selected) next.add(server.id);
              else next.delete(server.id);
              return next;
            });
          }}
          onSelectAll={(selected) => {
            if (selected) {
              setMcpSelectedIds(new Set(mcpPageItems.map(s => s.id)));
            } else {
              setMcpSelectedIds(new Set());
            }
          }}
          theme={theme}
        />
      </ErrorBoundary>
    );
  }

  const {
    skillPageItems, skillSortKey, skillSortDirection, setSkillSortKey, setSkillSortDirection,
    skillSelected, setSkillSelected, skillSelectedIds, setSkillSelectedIds,
  } = skillList;
  return (
    <ErrorBoundary name="Skills Table">
      <SkillsView
        skills={skillPageItems}
        totalCount={skills.skills.length}
        isSyncing={skills.isSyncing || skills.isLoading}
        lastError={skills.meta.lastError}
        sortKey={skillSortKey}
        sortDirection={skillSortDirection}
        onSortChange={(key, dir) => {
          setSkillSortKey(key);
          setSkillSortDirection(dir);
        }}
        activeSkillId={skillSelected?.id ?? null}
        onOpen={(skill) => setSkillSelected(prev => (prev?.id === skill.id ? null : skill))}
        onToggleFavorite={skills.toggleFavorite}
        onSyncAll={handleSync}
        onImportCustom={() => modalState.setShowImport(true)}
        selectedIds={skillSelectedIds}
        onSelect={(skill, selected) => {
          setSkillSelectedIds(prev => {
            const next = new Set(prev);
            if (selected) next.add(skill.id);
            else next.delete(skill.id);
            return next;
          });
        }}
        onSelectAll={(selected) => {
          if (selected) setSkillSelectedIds(new Set(skillPageItems.map(s => s.id)));
          else setSkillSelectedIds(new Set());
        }}
        theme={theme}
      />
    </ErrorBoundary>
  );
}
