/**
 * Detail panel for the open item of the active entity tab.
 *
 * `hasOpenDetail` is the single rule for "is there anything to show". The
 * caller must pass null to the layout when it is false: the layout sizes its
 * columns on whether the panel slot is filled, not on what the panel renders.
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
  const { uiState, modalState, models, handleUndoableDelete, handleToggleFavorite, handleToggleNSFWFlag, handleToggleImageNSFW } = controller;
  const { currentMcpSelected, setMcpSelected } = mcpList;
  const { currentSkillSelected, setSkillSelected } = skillList;

  const closeModel = () => {
    uiState.setOpen(null);
    uiState.setTriggerElement(null);
  };

  // Escape closes the open panel, as the shortcuts help says. A dialog on top closes first.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || escapeBlocked(event)) return;
      if (activeEntity === 'models') closeModel();
      else if (activeEntity === 'mcp') setMcpSelected(null);
      else setSkillSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** The same undo toast as for models, for a list without a hook of its own for it. */
  const offerUndo = (name: string, onUndo: () => void) => modalState.setUndoToast({
    message: t('detailPanel.deletedNamed', { defaultValue: 'Deleted "{{name}}"', name }),
    onUndo,
    duration: 5000,
  });

  if (activeEntity === 'models' && openModel) {
    return (
      <ErrorBoundary name="Detail Panel" onReset={closeModel}>
        <DetailPanel
          model={openModel}
          onClose={closeModel}
          onDelete={(id) => {
            const m = models.find(m => m.id === id);
            if (m) handleUndoableDelete([m]);
          }}
          triggerElement={uiState.triggerElement}
          hideNSFW={uiState.filters.hideNSFW}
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
          onDelete={(id) => {
            mcp.deleteServer(id);
            setMcpSelected(null);
            offerUndo(currentMcpSelected.name, () => mcp.restoreServer(currentMcpSelected));
          }}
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
          onDelete={(id) => {
            skills.deleteSkill(id);
            setSkillSelected(null);
            offerUndo(currentSkillSelected.name, () => skills.restoreSkill(currentSkillSelected));
          }}
          className="lg:max-h-[calc(100vh-100px)]"
        />
      </ErrorBoundary>
    );
  }

  return null;
}
