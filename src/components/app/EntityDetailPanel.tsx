/**
 * Detail panel for the open item of the active entity tab.
 *
 * `hasOpenDetail` is the single rule for "is there anything to show". The
 * caller must pass null to the layout when it is false: the layout sizes its
 * columns on whether the panel slot is filled, not on what the panel renders.
 */
import { useEffect } from 'react';
import type { Model } from '../../types';
import { ErrorBoundary } from '../ErrorBoundary';
import { DetailPanel } from '../DetailPanel';
import { MCPDetailPanel } from '../views/MCPDetailPanel';
import { SkillsDetailPanel } from '../views/SkillsDetailPanel';
import { escapeBlocked } from '../../hooks/shortcutGuard';
import { McpListState } from '../../hooks/useMcpListState';
import { SkillListState } from '../../hooks/useSkillListState';
import { ActiveEntity, DashboardController, McpStore, SkillStore } from './types';

interface EntityDetailPanelProps {
  activeEntity: ActiveEntity;
  /** The live record of the open model (see useOpenModel). */
  openModel: Model | null;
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

export function EntityDetailPanel({ activeEntity, openModel, controller, mcp, skills, mcpList, skillList }: EntityDetailPanelProps) {
  const { uiState, selection, handleToggleFavorite, handleToggleNSFWFlag, handleToggleImageNSFW } = controller;
  const server = mcpList.openRecord;
  const skill = skillList.openRecord;
  const close = {
    models: () => uiState.setOpen(null),
    mcp: () => mcpList.setOpenId(null),
    skills: () => skillList.setOpenId(null),
  }[activeEntity];

  // Escape closes the open panel, as the shortcuts help says. A dialog on top closes first.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !escapeBlocked(event)) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (activeEntity === 'models' && openModel) {
    return (
      <ErrorBoundary name="Detail Panel" onReset={close}>
        <DetailPanel
          model={openModel}
          onClose={close}
          onDelete={() => selection.deleteWithUndo([openModel])}
          hideNSFW={uiState.filters.hideNSFW}
          onToggleFavorite={handleToggleFavorite}
          onToggleNSFWFlag={handleToggleNSFWFlag}
          onToggleImageNSFW={handleToggleImageNSFW}
        />
      </ErrorBoundary>
    );
  }

  if (activeEntity === 'mcp' && server) {
    return (
      <ErrorBoundary name="MCP Detail Panel" onReset={close}>
        <MCPDetailPanel
          server={server}
          onClose={close}
          onToggleFavorite={() => mcp.toggleFavorite(server.id)}
          onDelete={() => mcpList.selection.deleteWithUndo([server])}
        />
      </ErrorBoundary>
    );
  }

  if (activeEntity === 'skills' && skill) {
    return (
      <ErrorBoundary name="Skills Detail Panel" onReset={close}>
        <SkillsDetailPanel
          skill={skill}
          onClose={close}
          onToggleFavorite={() => skills.toggleFavorite(skill.id)}
          onDelete={() => skillList.selection.deleteWithUndo([skill])}
        />
      </ErrorBoundary>
    );
  }

  return null;
}
