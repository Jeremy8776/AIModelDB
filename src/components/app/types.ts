/** Shared prop types for the entity-aware slot components in this folder. */
import type { useDashboardController } from '../../hooks/useDashboardController';
import type { useMCPServers } from '../../hooks/useMCPServers';
import type { useSkills } from '../../hooks/useSkills';
import type { EntityType } from '../../types';

export type DashboardController = ReturnType<typeof useDashboardController>;
export type McpStore = ReturnType<typeof useMCPServers>;
export type SkillStore = ReturnType<typeof useSkills>;
export type ActiveEntity = EntityType;
