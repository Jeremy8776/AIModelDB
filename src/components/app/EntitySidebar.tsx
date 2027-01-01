/**
 * Filters sidebar for the active entity tab (Models, MCP or Skills).
 * Always renders a sidebar; the caller decides whether to show one at all.
 */
import { ErrorBoundary } from '../ErrorBoundary';
import { FiltersSidebar } from '../layout/FiltersSidebar';
import { MCPFiltersSidebar } from '../views/MCPFiltersSidebar';
import { SkillsFiltersSidebar } from '../views/SkillsFiltersSidebar';
import { McpListState } from '../../hooks/useMcpListState';
import { SkillListState } from '../../hooks/useSkillListState';
import { ActiveEntity, DashboardController } from './types';

interface EntitySidebarProps {
  activeEntity: ActiveEntity;
  controller: DashboardController;
  mcpList: McpListState;
  skillList: SkillListState;
}

export function EntitySidebar({ activeEntity, controller, mcpList, skillList }: EntitySidebarProps) {
  if (activeEntity === 'models') {
    const { uiState } = controller;
    return (
      <ErrorBoundary name="Filters">
        <FiltersSidebar
          filters={uiState.filters}
          onChange={uiState.setFilters}
          onClear={uiState.clearFilters}
          memoryGb={controller.settings.memoryGb ?? null}
          onMemoryChange={memoryGb => { void controller.saveSettings({ memoryGb }); }}
        />
      </ErrorBoundary>
    );
  }

  if (activeEntity === 'mcp') {
    return (
      <ErrorBoundary name="MCP Filters">
        <MCPFiltersSidebar
          transports={mcpList.mcpTransports}
          deprecatedCount={mcpList.deprecatedCount}
          filters={mcpList.mcpFilters}
          onChange={mcpList.setMcpFilters}
          hasFilters={mcpList.hasMcpFilters}
          onClear={mcpList.clearMcpFilters}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary name="Skills Filters">
      <SkillsFiltersSidebar
        families={skillList.skillFamilies}
        filters={skillList.skillFilters}
        onChange={skillList.setSkillFilters}
        hasFilters={skillList.hasSkillFilters}
        onClear={skillList.clearSkillFilters}
      />
    </ErrorBoundary>
  );
}
