/**
 * Detail panel for the open item of the active entity tab.
 *
 * `hasOpenDetail` is the single rule for "is there anything to show". The
 * caller must pass null to the layout when it is false: the layout sizes its
 * columns on whether the panel slot is filled, not on what the panel renders.
 */
import { ErrorBoundary } from '../ErrorBoundary';
import { DetailPanel } from '../DetailPanel';
import { MCPDetailPanel } from '../views/MCPDetailPanel';
import { SkillsDetailPanel } from '../views/SkillsDetailPanel';
import { McpListState } from '../../hooks/useMcpListState';
import { SkillListState } from '../../hooks/useSkillListState';
import { ActiveEntity, DashboardController, McpStore, SkillStore } from './types';

interface EntityDetailPanelProps {
  activeEntity: ActiveEntity;
  controller: DashboardController;
  mcp: McpStore;
  skills: SkillStore;
  mcpList: McpListState;
  skillList: SkillListState;
}

export function hasOpenDetail(
  activeEntity: ActiveEntity,
  openModel: unknown,
  openMcpServer: unknown,
  openSkill: unknown,
): boolean {
  if (activeEntity === 'models') return !!openModel;
  if (activeEntity === 'mcp') return !!openMcpServer;
  return activeEntity === 'skills' && !!openSkill;
}

export function EntityDetailPanel({ activeEntity, controller, mcp, skills, mcpList, skillList }: EntityDetailPanelProps) {
  const { uiState, visibleItems, models, handleUndoableDelete, handleToggleFavorite, handleToggleNSFWFlag, handleToggleImageNSFW } = controller;
  const { currentMcpSelected, setMcpSelected } = mcpList;
  const { currentSkillSelected, setSkillSelected } = skillList;

  if (activeEntity === 'models' && uiState.open) {
    return (
      <ErrorBoundary name="Detail Panel" onReset={() => {
        uiState.setOpen(null);
        uiState.setTriggerElement(null);
      }}>
        <DetailPanel
          model={visibleItems.find(m => m.id === uiState.open?.id) || uiState.open}
          onClose={() => {
            uiState.setOpen(null);
            uiState.setTriggerElement(null);
          }}
          onDelete={(id) => {
            const m = models.find(m => m.id === id);
            if (m) handleUndoableDelete([m]);
          }}
          triggerElement={uiState.triggerElement}
          hideNSFW={uiState.hideNSFW}
          className="lg:max-h-[calc(100vh-100px)]"
          onToggleFavorite={handleToggleFavorite}
          onToggleNSFWFlag={handleToggleNSFWFlag}
          onToggleImageNSFW={handleToggleImageNSFW}
        />
      </ErrorBoundary>
    );
  }

  if (activeEntity === 'mcp' && currentMcpSelected) {
    return (
      <ErrorBoundary name="MCP Detail Panel" onReset={() => setMcpSelected(null)}>
        <MCPDetailPanel
          server={currentMcpSelected}
          onClose={() => setMcpSelected(null)}
          onToggleFavorite={mcp.toggleFavorite}
          onDelete={mcp.deleteServer}
          className="lg:max-h-[calc(100vh-100px)]"
        />
      </ErrorBoundary>
    );
  }

  if (activeEntity === 'skills' && currentSkillSelected) {
    return (
      <ErrorBoundary name="Skills Detail Panel" onReset={() => setSkillSelected(null)}>
        <SkillsDetailPanel
          skill={currentSkillSelected}
          onClose={() => setSkillSelected(null)}
          onToggleFavorite={skills.toggleFavorite}
          onDelete={skills.deleteSkill}
          className="lg:max-h-[calc(100vh-100px)]"
        />
      </ErrorBoundary>
    );
  }

  return null;
}
