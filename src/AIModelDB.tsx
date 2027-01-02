import { useCallback, useMemo } from "react";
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
import { useNewRecordCounts, useWhatIsNew } from "./hooks/useWhatIsNew";
import { useMcpAgentBridge } from "./hooks/useMcpAgentBridge";
import { useTrayLabels } from './hooks/useTrayLabels';
import { ModalManager } from "./components/ModalManager";
import { LoadingScreen } from "./components/LoadingScreen";
import { DatabaseErrorScreen, type UnreadableList } from "./components/DatabaseErrorScreen";
import { Header } from "./components/layout/Header";
import { MainLayout } from "./components/layout/MainLayout";
import { FloatingToolbar } from "./components/layout/FloatingToolbar";
import { EntityPanel, EntityTabs } from "./components/layout/EntityTabs";
import { EntitySidebar } from "./components/app/EntitySidebar";
import { EntityContent } from "./components/app/EntityContent";
import { EntityToolbar } from "./components/app/EntityToolbar";
import { EntityDetailPanel, hasOpenDetail } from "./components/app/EntityDetailPanel";
import { useEntityImport } from "./components/app/useEntityImport";
import { useOpenModel } from "./components/app/useOpenModel";
import { countFailedSources } from "./components/toasts/failedSources";
import { useDatabaseDelete } from "./hooks/useDatabaseDelete";
import { TitleBar } from "./components/TitleBar";
import { UpdateProgress } from "./components/UpdateProgress";
import { EmptyState } from "./components/EmptyState";
import { WhatIsNewBar } from "./components/WhatIsNewBar";
import { clearRecordHistory } from "./services/recordHistory";
import { compileSearch } from "./utils/searchMatch";
import { buildSearchSuggestions } from "./utils/searchSuggestions";
import { isElectron } from "./utils/electron";
import { isHostedBuild } from "./utils/hosted";
import { HostedNotice } from "./components/HostedNotice";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { shouldShowDatabaseWelcome } from "./utils/databaseVisibility";
import type { EntityType } from "./types";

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
  const { activeEntity, setActiveEntity } = useEntityType();
  const whatIsNew = useWhatIsNew();
  const controller = useDashboardController(activeEntity === 'models', whatIsNew.keep);
  const mcp = useMCPServers();
  const skills = useSkills();
  const listContext = {
    query: controller.searchQuery,
    keep: whatIsNew.keep,
    feedback: { setUndoToast: controller.modalState.setUndoToast, addConsoleLog: controller.consoleLogging.addConsoleLog },
  };
  const mcpList = useMcpListState(mcp, { ...listContext, visible: activeEntity === 'mcp' });
  const skillList = useSkillListState(skills, { ...listContext, visible: activeEntity === 'skills' });
  const { anyGlobalSyncing, handleSync, syncNow, handleFullSync, canCancelSync, handleCancelSync } = useGlobalSync(controller, mcp, skills);
  const newRecords = useNewRecordCounts(
    whatIsNew,
    { models: controller.models, mcp: mcp.servers, skills: skills.skills },
    controller.syncState.isSyncing || mcp.isSyncing || skills.isSyncing,
  );
  useTrayLabels();
  useMcpAgentBridge({
    models: controller.models,
    setModels: controller.setModels,
    servers: mcp.servers,
    setServers: mcp.setServers,
    skills: skills.skills,
    setSkills: skills.setSkills,
    isLoading: controller.isLoading || mcp.isLoading || skills.isLoading || Boolean(controller.loadError || mcp.loadError || skills.loadError),
    log: controller.consoleLogging.addConsoleLog,
  });
  const { importEntities, exportDatabase } = useEntityImport({
    models: controller.models,
    servers: mcp.servers,
    mergeServers: mcp.mergeServers,
    skills: skills.skills,
    mergeSkills: skills.mergeSkills,
    setImportToast: controller.modalState.setImportToast,
    log: controller.consoleLogging.addConsoleLog,
  });

  useDatabaseDelete({
    stopSyncs: handleCancelSync,
    clearServers: mcp.clearAll,
    clearSkills: () => { skills.clearAll(); clearRecordHistory(); },
    log: controller.consoleLogging.addConsoleLog,
  });
  const openModel = useOpenModel(controller.models, controller.uiState);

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
    stopValidation,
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
    isSaving,
  } = controller;

  // Everything about the search uses the deferred text (`searchQuery`) and the matches that the
  // lists already have, so each list is searched once. These hooks must sit ABOVE the isLoading
  // early return so hook order stays stable across loading/loaded renders.
  const { searchQuery, modelsMatched } = controller;
  const mcpMatched = mcpList.matched;
  const skillsMatched = skillList.matched;
  const matchCounts = { models: modelsMatched.length, mcp: mcpMatched.length, skills: skillsMatched.length };
  const suggest = useCallback(
    (query: string, cursor: number) => buildSearchSuggestions({
      query,
      cursor,
      models,
      mcp: mcp.servers,
      skills: skills.skills,
      matches: { models: modelsMatched, mcp: mcpMatched, skills: skillsMatched },
    }),
    [models, mcp.servers, skills.skills, modelsMatched, mcpMatched, skillsMatched]
  );
  const openResult = (entity: EntityType, id: string) => {
    setActiveEntity(entity);
    if (entity === 'models') uiState.setOpen(models.find(m => m.id === id) ?? null);
    else if (entity === 'mcp') mcpList.setOpenId(id);
    else skillList.setOpenId(id);
  };
  // "qwen:7b" looks like a filter and finds a name, so an unknown filter only matters without results.
  const searchIssues = compileSearch(activeEntity, searchQuery).issues
    .filter(issue => issue.kind === 'value' || matchCounts[activeEntity] === 0);
  const databaseCounts = useMemo(() => ({
    models: models.length,
    mcp: mcp.servers.length,
    skills: skills.skills.length,
  }), [models.length, mcp.servers.length, skills.skills.length]);
  const showDatabaseWelcome = shouldShowDatabaseWelcome(databaseCounts, anyGlobalSyncing);

  const loadFailed = Boolean(controller.loadError || mcp.loadError || skills.loadError);
  useKeyboardShortcuts(searchRef, () => { if (!isLoading && !loadFailed) handleSync(); }, {
    onShowShortcuts: () => setShowShortcutsModal(true),
    onOpenSettings: () => modalState.setShowSync(true),
  });

  // Loading screen
  if (isLoading) {
    return (
      <LoadingScreen
        theme={theme === 'dark' ? 'dark' : 'light'}
      />
    );
  }

  // A list that could not be read is not empty: nothing may sync into it or save over it.
  const unreadable: UnreadableList[] = [
    { name: t('entityTabs.models'), error: controller.loadError, startEmpty: () => controller.startWith([]) },
    { name: t('entityTabs.mcp'), error: mcp.loadError, startEmpty: mcp.startEmpty },
    { name: t('entityTabs.skills'), error: skills.loadError, startEmpty: skills.startEmpty },
  ].flatMap(list => (list.error ? [{ ...list, error: list.error }] : []));
  if (unreadable.length > 0) {
    return (
      <>
        <TitleBar />
        <DatabaseErrorScreen
          lists={unreadable}
          backup={controller.loadError ? controller.syncHistory.history.find(item => (item.kind ?? 'model') === 'model') : undefined}
          onRestore={async id => {
            const backup = await controller.syncHistory.readSnapshot(id);
            if (backup) controller.startWith(backup);
            return backup !== null;
          }}
        />
      </>
    );
  }

  // Tabs sit directly above the content's own card; the active tab's bottom
  // edge overlaps (and effectively paints over) the table's top border so it
  // appears merged with the workspace beneath. No outer wrapper card: that
  // would produce double borders since ModelTable / MCPTable each already
  // render their own card chrome.
  const contentNode = showDatabaseWelcome ? (
    <EmptyState
      onGetData={isHostedBuild() ? undefined : syncNow}
      onSetupSources={isHostedBuild() ? undefined : () => modalState.setShowOnboarding(true)}
      onImport={() => modalState.setShowImport(true)}
    />
  ) : (
    <div>
      <WhatIsNewBar view={whatIsNew} entity={activeEntity} copies={newRecords.copies} onOpenModel={id => openResult('models', id)} />
      <EntityTabs
        matchCounts={matchCounts}
        hasActiveQuery={searchQuery.length > 0 || whatIsNew.since !== null}
        whatIsNew={isHostedBuild() ? undefined : {
          total: newRecords.lastSyncTotal,
          isOpen: whatIsNew.since !== null,
          onToggle: () => whatIsNew.setSince(whatIsNew.since === null ? 'sync' : null),
        }}
      />
      <EntityPanel entity={activeEntity}>
        <EntityContent
          activeEntity={activeEntity}
          controller={controller}
          mcp={mcp}
          skills={skills}
          mcpList={mcpList}
          skillList={skillList}
          matchCounts={matchCounts}
          emptyMessage={whatIsNew.since === null ? undefined : t('whatIsNew.nothing', { defaultValue: 'Nothing new here in this period.' })}
          handleSync={handleSync}
        />
      </EntityPanel>
    </div>
  );

  // The layout widens the table when this slot is null, so pass null (not a
  // component that renders nothing) when no item is open.
  const detailPanelNode = hasOpenDetail(activeEntity, openModel, mcpList.openRecord, skillList.openRecord) ? (
    <EntityDetailPanel
      activeEntity={activeEntity}
      openModel={openModel}
      controller={controller}
      mcp={mcp}
      skills={skills}
      mcpList={mcpList}
      skillList={skillList}
    />
  ) : null;

  // Each tab keeps its own selection. The bar is not there without one.
  const { selection } = controller;
  const bars = {
    models: { ...selection, compare: selection.selected, askDelete: () => selection.deleteSelected(filtered) },
    mcp: { ...mcpList.selection, compare: undefined, askDelete: () => mcpList.selection.deleteSelected(mcpList.filtered) },
    skills: { ...skillList.selection, compare: undefined, askDelete: () => skillList.selection.deleteSelected(skillList.filtered) },
  };
  const bar = bars[activeEntity];
  const floatingToolbarNode = (
    <FloatingToolbar
      key={activeEntity}
      count={bar.selected.length}
      compare={bar.compare}
      theme={theme}
      onDelete={bar.askDelete}
      onExport={bar.exportSelected}
      onClear={bar.clear}
    />
  );

  return (
    <>
      <TitleBar />
      {/* --titlebar-h drives every sticky offset below. It's 2rem when the
          Electron custom title bar is present, 0 in the browser (where TitleBar
          renders nothing) — so the toolbar and table headers stick flush to the
          real top in both environments, with no uncovered strip for rows to
          bleed through.
          --console-h is the strip at the bottom that the Console button covers, so
          the page can scroll past it. --filters-clear shortens the filters for the
          same button. It is larger, because the header pushes the filters down
          until the page scrolls. */}
      <div
        className={`min-h-screen ${bgRoot}`}
        style={{
          ['--titlebar-h' as string]: isElectron() ? '2rem' : '0px',
          ['--console-h' as string]: settings.showConsoleButton ? '4.5rem' : '0px',
          ['--filters-clear' as string]: settings.showConsoleButton ? '7.5rem' : '0px',
        } as React.CSSProperties}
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
          suggest={suggest}
          onOpenResult={openResult}
          searchIssues={searchIssues}
          searchPlaceholder={
            activeEntity === 'mcp'
              ? t('header.searchPlaceholderMcp', { defaultValue: 'Search MCP servers, models, and skills…' })
              : activeEntity === 'skills'
                ? t('header.searchPlaceholderSkills', { defaultValue: 'Search skills, models, and MCP servers…' })
                : t('header.searchPlaceholderAll', { defaultValue: 'Search models, MCP servers, and skills…' })
          }
          isSyncing={syncState.isSyncing || mcp.isSyncing || skills.isSyncing || isSaving}
          onSync={isHostedBuild() ? undefined : handleSync}
          onCancelSync={canCancelSync ? handleCancelSync : undefined}
          onAddModel={activeEntity === 'models' ? () => modalState.setShowAddModel(true) : undefined}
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
            handleGlobalExport={() => modalState.setShowExportModal(true)}
          />
        </div>
        )}

        <MainLayout
          sidebar={showDatabaseWelcome ? null : (
            <EntitySidebar activeEntity={activeEntity} controller={controller} mcpList={mcpList} skillList={skillList} />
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
          isValidating={isValidating}
          stopValidation={stopValidation}
          validationProgress={validationProgress}
          setValidationToast={validationState.setValidationToast}
          flagModalOpen={flagModalOpen}
          setFlagModalOpen={setFlagModalOpen}
          modelToFlag={modelToFlag}
          setModelToFlag={setModelToFlag}
          onAddModel={model => { addModel(model); uiState.setOpen(model); }}
          onImport={importModels}
          onImportEntities={importEntities}
          lists={{
            model: { items: controller.models, replace: controller.setModels },
            mcp_server: { items: mcp.servers, replace: mcp.setServers },
            skill: { items: skills.skills, replace: skills.setSkills },
          }}
          onExportDatabase={exportDatabase}
          onSyncNow={syncNow}
          onCancelSync={canCancelSync ? handleCancelSync : undefined}
          isSyncing={anyGlobalSyncing}
          onFullSync={handleFullSync}
          selectedModelForEdit={selectedModelForEdit}
          showModelEditor={showModelEditor}
          onCloseModelEditor={closeModelEditor}
          onSaveModelEdit={saveModelEdit}
          hasApiProvider={hasApiProvider}
          failedSources={countFailedSources(modalState.importToast, {
            models: syncState.sourceErrors,
            mcp: mcp.meta.lastError,
            skills: skills.meta.lastError,
          })}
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
