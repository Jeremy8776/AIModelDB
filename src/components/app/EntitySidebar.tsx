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
  uiState: DashboardController['uiState'];
  theme: DashboardController['theme'];
  mcpList: McpListState;
  skillList: SkillListState;
}

export function EntitySidebar({ activeEntity, uiState, theme, mcpList, skillList }: EntitySidebarProps) {
  if (activeEntity === 'models') {
    return (
      <ErrorBoundary name="Filters">
        <FiltersSidebar
          domainPick={uiState.domainPick}
          onDomainChange={uiState.setDomainPick}
          minDownloads={uiState.minDownloads}
          onMinDownloadsChange={uiState.setMinDownloads}
          licenseTypes={uiState.licenseTypes}
          onLicenseTypesChange={uiState.setLicenseTypes}
          commercialAllowed={uiState.commercialAllowed}
          onCommercialAllowedChange={uiState.setCommercialAllowed}
          includeTags={uiState.includeTags}
          onIncludeTagsChange={uiState.setIncludeTags}
          excludeTags={uiState.excludeTags}
          onExcludeTagsChange={uiState.setExcludeTags}
          favoritesOnly={uiState.favoritesOnly}
          onFavoritesOnlyChange={uiState.setFavoritesOnly}
          hideNSFW={uiState.hideNSFW}
          onHideNSFWChange={uiState.setHideNSFW}
          onClearFilters={() => {
            uiState.setLicenseTypes([]);
            uiState.setCommercialAllowed(null);
            uiState.setIncludeTags([]);
            uiState.setExcludeTags([]);
            uiState.setMinDownloads(0);
            uiState.setDomainPick('All');
            uiState.setFavoritesOnly(false);
            uiState.setHideNSFW(false);
          }}
          theme={theme}
        />
      </ErrorBoundary>
    );
  }

  if (activeEntity === 'mcp') {
    const {
      mcpTransports,
      mcpTransport, setMcpTransport,
      mcpRegistry, setMcpRegistry,
      mcpVerified, setMcpVerified,
      mcpFavoritesOnly, setMcpFavoritesOnly,
      mcpHasPackagesOnly, setMcpHasPackagesOnly,
      mcpHasRemotesOnly, setMcpHasRemotesOnly,
    } = mcpList;
    return (
      <ErrorBoundary name="MCP Filters">
        <MCPFiltersSidebar
          transports={mcpTransports}
          transport={mcpTransport}
          onTransportChange={setMcpTransport}
          registry={mcpRegistry}
          onRegistryChange={setMcpRegistry}
          verified={mcpVerified}
          onVerifiedChange={setMcpVerified}
          favoritesOnly={mcpFavoritesOnly}
          onFavoritesOnlyChange={setMcpFavoritesOnly}
          hasPackagesOnly={mcpHasPackagesOnly}
          onHasPackagesOnlyChange={setMcpHasPackagesOnly}
          hasRemotesOnly={mcpHasRemotesOnly}
          onHasRemotesOnlyChange={setMcpHasRemotesOnly}
          onClearFilters={() => {
            setMcpTransport('all');
            setMcpRegistry('all');
            setMcpVerified('all');
            setMcpFavoritesOnly(false);
            setMcpHasPackagesOnly(false);
            setMcpHasRemotesOnly(false);
          }}
        />
      </ErrorBoundary>
    );
  }

  const {
    skillType, setSkillType,
    skillOrigin, setSkillOrigin,
    skillFamily, setSkillFamily,
    skillFamilies,
    skillFavoritesOnly, setSkillFavoritesOnly,
  } = skillList;
  return (
    <ErrorBoundary name="Skills Filters">
      <SkillsFiltersSidebar
        type={skillType}
        onTypeChange={setSkillType}
        origin={skillOrigin}
        onOriginChange={setSkillOrigin}
        family={skillFamily}
        onFamilyChange={setSkillFamily}
        families={skillFamilies}
        favoritesOnly={skillFavoritesOnly}
        onFavoritesOnlyChange={setSkillFavoritesOnly}
        onClearFilters={() => {
          setSkillType('all');
          setSkillOrigin('all');
          setSkillFamily('all');
          setSkillFavoritesOnly(false);
        }}
      />
    </ErrorBoundary>
  );
}
