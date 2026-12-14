import { useMemo } from "react";
import { ThemeProvider } from "./context/ThemeContext";
import { SettingsProvider } from "./context/SettingsContext";
import { UpdateProvider } from "./context/UpdateContext";
import { ModalProvider } from "./context/ModalContext";
import { EntityTypeProvider, useEntityType } from "./context/EntityTypeContext";
import { useDashboardController } from "./hooks/useDashboardController";
import { useMCPServers } from "./hooks/useMCPServers";
import { useSkills } from "./hooks/useSkills";
import { useMcpListState } from "./hooks/useMcpListState";
import { useSkillListState } from "./hooks/useSkillListState";
import { useGlobalSync } from "./hooks/useGlobalSync";
import { useMcpAgentBridge } from "./hooks/useMcpAgentBridge";
import { ModalManager } from "./components/ModalManager";
import { LoadingScreen } from "./components/LoadingScreen";
import { Header } from "./components/layout/Header";
import { MainLayout } from "./components/layout/MainLayout";
import { FloatingToolbar } from "./components/layout/FloatingToolbar";
import { EntityTabs } from "./components/layout/EntityTabs";
import { EntitySidebar } from "./components/app/EntitySidebar";
import { EntityContent } from "./components/app/EntityContent";
import { EntityToolbar } from "./components/app/EntityToolbar";
import { EntityDetailPanel, hasOpenDetail } from "./components/app/EntityDetailPanel";
import { TitleBar } from "./components/TitleBar";
import { UpdateProgress } from "./components/UpdateProgress";
import { EmptyState } from "./components/EmptyState";
import { countQueryMatches } from "./utils/searchMatch";
import { buildSearchSuggestions } from "./utils/searchSuggestions";
import { buildDatabaseExportBundle } from "./utils/exportBundle";
import { isElectron } from "./utils/electron";
import { isHostedBuild } from "./utils/hosted";
import { HostedNotice } from "./components/HostedNotice";
import { shouldShowDatabaseWelcome } from "./utils/databaseVisibility";

/**
 * Main content component for the AI Model Database application.
 *
 * Single unified layout: Header + Toolbar + MainLayout(sidebar/content/detail).
 * The active entity tab (Models | MCP | Skills) swaps the contents of each
 * slot but never the layout itself. The per-tab slot contents live in
 * `./components/app/`; per-tab list state lives in `useMcpListState` and
 * `useSkillListState`.
 *
 * Every hook sits above the loading early return so hook order stays stable
 * across loading and loaded renders.
 */
function AIModelDBContent() {
  const { activeEntity } = useEntityType();
  const controller = useDashboardController();
  const mcp = useMCPServers();
  const skills = useSkills();
  const mcpList = useMcpListState(mcp.servers, controller.uiState.query);
  const skillList = useSkillListState(skills.skills, controller.uiState.query);
  const { anyGlobalSyncing, handleSync, handleFullSync } = useGlobalSync(controller, mcp, skills);
  useMcpAgentBridge({
    models: controller.models,
    setModels: controller.setModels,
    servers: mcp.servers,
    setServers: mcp.setServers,
    skills: skills.skills,
    setSkills: skills.setSkills,
    isLoading: controller.isLoading || mcp.isLoading || skills.isLoading,
    log: controller.consoleLogging.addConsoleLog,
    onModelFlagged: () => controller.modalState.setShowFlaggedModal(true),
  });

  const {
    t,
    theme,
    bgRoot,
    settings,
    saveSettings,
    updateState,
    showUpdateProgress,
    setShowUpdateProgress,
    showShortcutsModal,
    setShowShortcutsModal,
    uiState,
    syncState,
    validationState,
    validationSummary,
    setValidationSummary,
    showComponentValidationResults,
    setShowComponentValidationResults,
    handleViewValidationDetails,
    modalState,
    consoleLogging,
    isOnline,
    hasApiProvider,
    searchRef,
    flagModalOpen,
    setFlagModalOpen,
    modelToFlag,
    setModelToFlag,
    models,
    setModels,
    addModel,
    importModels,
    isValidating,
    validationJobs,
    pauseValidation,
    resumeValidation,
    stopValidation,
    clearFinishedValidationJobs,
    selectedModelForEdit,
    showModelEditor,
    closeModelEditor,
    saveModelEdit,
    showValidationModal,
    closeValidationModal,
    validateEntireDatabase,
    isLoading,
    validationProgress,
    filtered,
    visibleItems,
    syncAll,
    handleLiveSync,
    selectedIds,
    handleSelectAll,
    handleBulkDelete,
    handleBulkExport,
    isSaving,
  } = controller;

  // Cross-tab search match counts — must sit ABOVE the isLoading early return
  // so hook order stays stable across loading/loaded renders.
  const trimmedQuery = uiState.query.trim();
  const hasActiveQuery = trimmedQuery.length > 0;
  const matchCounts = useMemo(
    () => countQueryMatches(models, mcp.servers, skills.skills, trimmedQuery),
    [models, mcp.servers, skills.skills, trimmedQuery]
  );
  const searchSuggestions = useMemo(
    () => buildSearchSuggestions({
      query: uiState.query,
      models,
      mcp: mcp.servers,
      skills: skills.skills,
    }),
    [uiState.query, models, mcp.servers, skills.skills]
  );
  const databaseCounts = useMemo(() => ({
    models: models.length,
    mcp: mcp.servers.length,
    skills: skills.skills.length,
  }), [models.length, mcp.servers.length, skills.skills.length]);
  const showDatabaseWelcome = shouldShowDatabaseWelcome(databaseCounts, anyGlobalSyncing);

  // Loading screen
  if (isLoading) {
    return (
      <LoadingScreen
        theme={theme === 'dark' ? 'dark' : 'light'}
      />
    );
  }

  const handleGlobalExport = () => {
    const bundle = buildDatabaseExportBundle(models, mcp.servers, skills.skills);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-model-db-all-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    consoleLogging.addConsoleLog(`Exported all data: ${models.length} models, ${mcp.servers.length} MCP servers, ${skills.skills.length} skills.`);
  };

  const handleGlobalDeleteDatabase = () => {
    modalState.setConfirmationToast({
      title: t('confirmations.deleteDatabaseTitle'),
      message: t('confirmations.deleteDatabaseMessage'),
      type: 'error',
      confirmText: t('confirmations.deleteDatabaseConfirm'),
      onConfirm: () => {
        window.dispatchEvent(new CustomEvent('hard-reset'));
        mcp.clearAll();
        skills.clearAll();
        consoleLogging.addConsoleLog('Deleted all local database data.');
      }
    });
  };

  // Tabs sit directly above the content's own card; the active tab's bottom
  // edge overlaps (and effectively paints over) the table's top border so it
  // appears merged with the workspace beneath. No outer wrapper card: that
  // would produce double borders since ModelTable / MCPTable each already
  // render their own card chrome.
  const contentNode = showDatabaseWelcome ? (
    <EmptyState
      onSetupSources={isHostedBuild() ? undefined : () => modalState.setShowOnboarding(true)}
      onImport={() => modalState.setShowImport(true)}
    />
  ) : (
    <div>
      <EntityTabs matchCounts={matchCounts} hasActiveQuery={hasActiveQuery} />
      <EntityContent
        activeEntity={activeEntity}
        controller={controller}
        mcp={mcp}
        skills={skills}
        mcpList={mcpList}
        skillList={skillList}
        handleSync={handleSync}
      />
    </div>
  );

  // The layout widens the table when this slot is null, so pass null (not a
  // component that renders nothing) when no item is open.
  const detailPanelNode = hasOpenDetail(activeEntity, uiState.open, mcpList.currentMcpSelected, skillList.currentSkillSelected) ? (
    <EntityDetailPanel
      activeEntity={activeEntity}
      controller={controller}
      mcp={mcp}
      skills={skills}
      mcpList={mcpList}
      skillList={skillList}
    />
  ) : null;

  // Floating bulk-action toolbar is Models-specific (multi-select). Only render on Models.
  const floatingToolbarNode = activeEntity === 'models' && filtered.length > 0 ? (
    <FloatingToolbar
      selectedIds={selectedIds}
      models={visibleItems}
      theme={theme}
      onBulkDelete={handleBulkDelete}
      onBulkExport={handleBulkExport}
      onSelectAll={handleSelectAll}
    />
  ) : undefined;

  return (
    <>
      <TitleBar />
      {/* --titlebar-h drives every sticky offset below. It's 2rem when the
          Electron custom title bar is present, 0 in the browser (where TitleBar
          renders nothing) — so the toolbar and table headers stick flush to the
          real top in both environments, with no uncovered strip for rows to
          bleed through. */}
      <div
        className={`min-h-screen ${bgRoot}`}
        style={{ ['--titlebar-h' as string]: isElectron() ? '2rem' : '0px' } as React.CSSProperties}
      >
        <UpdateProgress
          show={showUpdateProgress}
          onDismiss={() => setShowUpdateProgress(false)}
        />

        <HostedNotice />

        {!isOnline && !isHostedBuild() && (
          <div className="bg-amber-500/90 backdrop-blur text-white text-xs font-bold text-center py-1 sticky top-0 z-50">
            {t('app.offlineMode')}
          </div>
        )}
        <Header
          query={uiState.query}
          onQueryChange={uiState.setQuery}
          searchRef={searchRef}
          searchSuggestions={searchSuggestions}
          searchPlaceholder={
            activeEntity === 'mcp'
              ? t('header.searchPlaceholderMcp', { defaultValue: 'Search MCP servers, models, and skills…' })
              : activeEntity === 'skills'
                ? t('header.searchPlaceholderSkills', { defaultValue: 'Search skills, models, and MCP servers…' })
                : t('header.searchPlaceholderAll', { defaultValue: 'Search models, MCP servers, and skills…' })
          }
          isSyncing={syncState.isSyncing || mcp.isSyncing || skills.isSyncing || isSaving}
          onSync={isHostedBuild() ? undefined : handleSync}
          onAddModel={() => modalState.setShowAddModel(true)}
          onImport={() => modalState.setShowImport(true)}
          onSettings={() => modalState.setShowSync(true)}
          theme={theme}
          hasUpdate={updateState.updateAvailable}
        />

        {/* Toolbar — pagination/actions are Models-specific; on other tabs we
            still want the row's vertical rhythm but with neutral content. */}
        {/* Fixed-height toolbar (sticks at top-8 = 32px, height 64px -> bottom at
            96px). The table headers below stick at top-[6rem] (96px) so they butt
            against the toolbar exactly with no gap for rows to bleed through. */}
        {!showDatabaseWelcome && (
        <div className="w-full px-4 sticky top-[var(--titlebar-h)] z-40 bg-bg grid items-center py-3 lg:py-0 lg:h-16">
          <EntityToolbar
            activeEntity={activeEntity}
            controller={controller}
            mcp={mcp}
            skills={skills}
            mcpList={mcpList}
            skillList={skillList}
            handleGlobalExport={handleGlobalExport}
            handleGlobalDeleteDatabase={handleGlobalDeleteDatabase}
          />
        </div>
        )}

        <MainLayout
          sidebar={showDatabaseWelcome ? null : (
            <EntitySidebar activeEntity={activeEntity} uiState={uiState} theme={theme} mcpList={mcpList} skillList={skillList} />
          )}
          content={contentNode}
          detailPanel={detailPanelNode}
          toolbar={floatingToolbarNode}
        />

        <ModalManager
          models={models}
          setModels={setModels}
          theme={theme === 'dark' ? 'dark' : 'light'}
          settings={settings}
          saveSettings={saveSettings}
          uiState={uiState}
          consoleLogging={consoleLogging}
          validationState={validationState}
          validationSummary={validationSummary}
          setValidationSummary={setValidationSummary}
          showComponentValidationResults={showComponentValidationResults}
          setShowComponentValidationResults={setShowComponentValidationResults}
          showValidationModal={showValidationModal}
          closeValidationModal={closeValidationModal}
          validateEntireDatabase={validateEntireDatabase}
          validationJobs={validationJobs}
          isValidating={isValidating}
          stopValidation={stopValidation}
          clearFinishedValidationJobs={clearFinishedValidationJobs}
          pauseValidation={pauseValidation}
          resumeValidation={resumeValidation}
          validationProgress={validationProgress}
          setValidationToast={validationState.setValidationToast}
          flagModalOpen={flagModalOpen}
          setFlagModalOpen={setFlagModalOpen}
          modelToFlag={modelToFlag}
          setModelToFlag={setModelToFlag}
          onAddModel={addModel}
          onImport={importModels}
          onLiveSync={handleLiveSync}
          syncAll={syncAll}
          onFullSync={handleFullSync}
          selectedModelForEdit={selectedModelForEdit}
          showModelEditor={showModelEditor}
          onCloseModelEditor={closeModelEditor}
          onSaveModelEdit={saveModelEdit}
          hasApiProvider={hasApiProvider}
          showShortcutsModal={showShortcutsModal}
          setShowShortcutsModal={setShowShortcutsModal}
          handleViewValidationDetails={handleViewValidationDetails}
        />
      </div>
    </>
  );
}

export default function AIModelDB() {
  return (
    <ThemeProvider>
      <SettingsProvider>
        <UpdateProvider>
          <ModalProvider>
            <EntityTypeProvider>
              <AIModelDBContent />
            </EntityTypeProvider>
          </ModalProvider>
        </UpdateProvider>
      </SettingsProvider>
    </ThemeProvider>
  );
}
