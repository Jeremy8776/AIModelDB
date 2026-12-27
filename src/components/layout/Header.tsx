/**
 * Header Component
 * 
 * Main header bar containing search input and action buttons.
 * Provides quick access to sync, add model, import, and settings functions.
 * 
 * @module Header
 */

import React from "react";
import { Search, RefreshCw, Plus, Upload, Wrench, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SearchOperator, SearchSuggestion, SearchSuggestionEntity } from "../../utils/searchSuggestions";

/**
 * Props for the Header component
 */
export interface HeaderProps {
    query: string;
    onQueryChange: (query: string) => void;
    searchRef: React.RefObject<HTMLInputElement | null>;
    searchPlaceholder?: string;
    searchSuggestions?: SearchSuggestion[];
    isSyncing: boolean;
    /** Omit to hide the sync button (the hosted offline build has no sync). */
    onSync?: () => void;
    /** Pass only while a sync is running that can be stopped: it shows the Cancel button. */
    onCancelSync?: () => void;
    onAddModel: () => void;
    onImport: () => void;
    onSettings: () => void;
    theme: "light" | "dark";
    hasUpdate?: boolean;
}

/**
 * Header component with search bar and action buttons.
 * 
 * Features:
 * - Search input with keyboard shortcut (/)
 * - Update Database button with loading state
 * - Add Model, Import, and Settings buttons
 * - Theme-aware styling
 * - Update notification dot on Settings button
 * 
 * @param props - Header component props
 * @returns JSX.Element
 */
export function Header({
    query,
    onQueryChange,
    searchRef,
    searchPlaceholder,
    searchSuggestions = [],
    isSyncing,
    onSync,
    onCancelSync,
    onAddModel,
    onImport,
    onSettings,
    theme,
    hasUpdate = false
}: HeaderProps) {
    const { t } = useTranslation();
    const [showSuggestions, setShowSuggestions] = React.useState(false);
    const hintText: Record<SearchOperator, { label: string; detail: string }> = {
        provider: { label: t('searchHints.provider', { defaultValue: 'Provider' }), detail: t('searchHints.providerDesc', { defaultValue: 'Filter models by provider' }) },
        source: { label: t('searchHints.source', { defaultValue: 'Source' }), detail: t('searchHints.sourceDesc', { defaultValue: 'Filter by source catalog' }) },
        domain: { label: t('searchHints.domain', { defaultValue: 'Domain' }), detail: t('searchHints.domainDesc', { defaultValue: 'Filter models by domain' }) },
        tag: { label: t('searchHints.tag', { defaultValue: 'Tag' }), detail: t('searchHints.tagDesc', { defaultValue: 'Filter by tag' }) },
        license: { label: t('searchHints.license', { defaultValue: 'License' }), detail: t('searchHints.licenseDesc', { defaultValue: 'Filter by license' }) },
    };
    const entityText: Record<SearchSuggestionEntity, string> = {
        models: t('entityTabs.models', { defaultValue: 'Models' }),
        mcp: t('entityTabs.mcp', { defaultValue: 'MCP Servers' }),
        skills: t('entityTabs.skills', { defaultValue: 'Skills' }),
    };
    // Styling based on theme
    const bgHeader = "border-border bg-bg/80 backdrop-blur-md";
    const bgInput = "border-border bg-bg-input text-text placeholder:text-text-secondary focus-within:ring-2 focus-within:ring-accent focus-within:border-transparent transition-all";

    return (
        // z-[45] lifts the header's stacking context above the sticky toolbar
        // (z-40) and the entity tabs (z-30) so the search suggestions dropdown
        // (z-50, nested here) renders over them. Kept below the titlebar and
        // modal layer (both z-50) so scroll + modal layering stay correct.
        <header className={`app-header relative z-[45] ${bgHeader} border-b`}>
            <div className="flex w-full items-center justify-between gap-3 px-4 py-2">
                <div className="relative w-full max-w-md">
                    <div className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 border transition-all ${bgInput}`}>
                    <Search className="size-4 opacity-50 flex-shrink-0" />
                    <input
                        ref={searchRef}
                        value={query}
                        onChange={e => onQueryChange(e.target.value)}
                        onFocus={() => setShowSuggestions(true)}
                        onBlur={() => window.setTimeout(() => setShowSuggestions(false), 120)}
                        placeholder={searchPlaceholder || t('header.searchPlaceholder')}
                        className="w-full h-full !bg-transparent text-sm search-input-reset shadow-none appearance-none placeholder:opacity-70"
                    />
                    </div>
                    {showSuggestions && searchSuggestions.length > 0 && (
                        <div className="absolute start-0 end-0 top-[calc(100%+0.35rem)] z-50 overflow-hidden rounded-lg border border-border bg-bg-card shadow-xl">
                            <div className="max-h-80 overflow-y-auto py-1">
                                {searchSuggestions.map((suggestion, index) => {
                                    const hint = suggestion.operator && hintText[suggestion.operator];
                                    const detail = suggestion.detail ?? hint?.detail;
                                    return (
                                    <button
                                        key={`${suggestion.kind}-${suggestion.entity || 'hint'}-${suggestion.value}-${index}`}
                                        type="button"
                                        onMouseDown={(event) => event.preventDefault()}
                                        onClick={() => {
                                            onQueryChange(suggestion.value);
                                            setShowSuggestions(false);
                                            searchRef.current?.focus();
                                        }}
                                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm text-text hover:bg-bg/70"
                                    >
                                        <span className="min-w-0">
                                            <span className="block truncate font-medium">{suggestion.label ?? hint?.label}</span>
                                            {detail && (
                                                <span className="block truncate text-xs text-text-secondary">{detail}</span>
                                            )}
                                        </span>
                                        <span className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-normal text-text-secondary">
                                            {suggestion.entity ? entityText[suggestion.entity] : t('searchHints.badge', { defaultValue: 'Hint' })}
                                        </span>
                                    </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                    {onSync && (
                    <button
                        id="header-update-db-btn"
                        onClick={onSync}
                        disabled={isSyncing}
                        className="header-action-btn inline-flex items-center gap-2 rounded-xl px-4 h-10 text-sm font-semibold bg-accent hover:bg-accent-dark hover:text-white disabled:opacity-60"
                        title={t('header.syncModels')}
                    >
                        <RefreshCw className={`size-4 ${isSyncing ? 'animate-spin' : ''}`} />
                        <span>{t('header.syncModels')}</span>
                    </button>
                    )}
                    {onCancelSync && (
                    <button
                        type="button"
                        onClick={onCancelSync}
                        className="header-action-btn inline-flex items-center gap-1.5 rounded-xl px-3 h-10 text-sm font-medium border border-border bg-bg-card text-text"
                        title={t('header.cancelSyncHint', { defaultValue: 'Stop the sync. Models that were already added stay.' })}
                    >
                        <X className="size-4" />
                        <span>{t('header.cancelSync', { defaultValue: 'Cancel sync' })}</span>
                    </button>
                    )}
                    <button
                        onClick={onAddModel}
                        className="header-action-btn rounded-xl h-10 w-10 flex items-center justify-center border"
                        style={{
                            backgroundColor: 'var(--bgCard)',
                            borderColor: 'var(--border)',
                            color: 'var(--text)'
                        }}
                        title={t('header.addModel')}
                    >
                        <Plus className="size-4" />
                    </button>
                    <button
                        onClick={onImport}
                        className="header-action-btn rounded-xl h-10 w-10 flex items-center justify-center border"
                        style={{
                            backgroundColor: 'var(--bgCard)',
                            borderColor: 'var(--border)',
                            color: 'var(--text)'
                        }}
                        title={t('header.importModels')}
                    >
                        <Upload className="size-4" />
                    </button>
                    <button
                        onClick={onSettings}
                        className="header-action-btn rounded-xl h-10 w-10 flex items-center justify-center border relative bg-bg-card border-border text-text"
                        title={t('header.openSettings')}
                    >
                        <Wrench className="size-4" />
                        {hasUpdate && (
                            <span className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-black animate-pulse" />
                        )}
                    </button>
                </div>
            </div>
        </header>
    );
}


