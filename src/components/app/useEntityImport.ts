/**
 * Import and export of the whole database, across the three lists.
 *
 * MCP servers and skills merge into their stores with the same helpers a sync
 * uses, so an import adds and fills in; it never replaces a list. Models have
 * their own path (useModelMerge), which also shows their result.
 */
import { useCallback } from 'react';
import { exportDatabaseBundle } from '../../services/exportService';
import { MCPServer, Model, Skill } from '../../types';
import { appendMCPServers, appendSkills } from '../../utils/entityMerge';
import { buildDatabaseExportBundle } from '../../utils/exportBundle';
import type { ImportToastData } from '../../hooks/useModalState';

interface EntityStores {
  models: Model[];
  servers: MCPServer[];
  mergeServers: (servers: MCPServer[]) => void;
  skills: Skill[];
  mergeSkills: (skills: Skill[]) => void;
  setImportToast: (toast: ImportToastData | null) => void;
  log: (message: string) => void;
}

export function useEntityImport({ models, servers, mergeServers, skills, mergeSkills, setImportToast, log }: EntityStores) {
  const importEntities = useCallback((newServers: MCPServer[], newSkills: Skill[]) => {
    const found = newServers.length + newSkills.length;
    const added = appendMCPServers(servers, newServers).length - servers.length
      + appendSkills(skills, newSkills).length - skills.length;
    mergeServers(newServers);
    mergeSkills(newSkills);
    setImportToast({
      scope: 'import',
      found,
      added,
      updated: found - added,
      flagged: 0,
      entityBreakdown: { mcp: newServers.length, skills: newSkills.length },
    });
    log(`Imported ${newServers.length} MCP servers and ${newSkills.length} skills (${added} new).`);
  }, [servers, mergeServers, skills, mergeSkills, setImportToast, log]);

  const exportDatabase = useCallback(() => {
    exportDatabaseBundle(buildDatabaseExportBundle(models, servers, skills));
    log(`Exported all data: ${models.length} models, ${servers.length} MCP servers, ${skills.length} skills.`);
  }, [models, servers, skills, log]);

  return { importEntities, exportDatabase };
}
