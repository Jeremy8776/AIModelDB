import { useDialog } from '../hooks/useDialog';
import React, { useState, useContext, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Database, Key, CheckCircle, ArrowRight, ArrowLeft, X, Cpu, RefreshCw, AlertCircle } from 'lucide-react';
import ThemeContext from '../context/ThemeContext';
import { useSettings } from '../context/SettingsContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { ThemedSelect } from './ThemedSelect';
import { SourceCategoryTabs } from './SourceCategoryTabs';
import { handleExternalLink } from '../utils/external-links';
import {
    DisplayEntitySource,
    EntitySourceCategory,
    getSourceCategorySummary,
    getSourcesForSurface,
} from '../services/sources/entitySources';

interface OnboardingWizardProps {
    isOpen: boolean;
    onClose: () => void;
    onComplete: () => void;
    initialStep?: number;
}

export function OnboardingWizard({ isOpen, onClose, onComplete, initialStep = 1 }: OnboardingWizardProps) {
    const { theme } = useContext(ThemeContext);
    const { t } = useTranslation();
    const dialogProps = useDialog();
    const { settings, saveSettings } = useSettings();
    const [step, setStep] = useState(initialStep);
    const [activeSourceCategory, setActiveSourceCategory] = useState<EntitySourceCategory>('models');

    // Reset step when modal re-opens with a new initialStep
    useEffect(() => {
        if (isOpen) {
            setStep(initialStep);
        }
    }, [isOpen, initialStep]);

    const [selectedSources, setSelectedSources] = useState<Record<string, boolean>>(() => ({
        huggingface: settings?.dataSources?.huggingface ?? true,
        github: settings?.dataSources?.github ?? true,
        artificialanalysis: settings?.dataSources?.artificialanalysis ?? true,
        civitai: settings?.dataSources?.civitai ?? true,
        openmodeldb: settings?.dataSources?.openmodeldb ?? true,
        civitasbay: settings?.dataSources?.civitasbay ?? true,
        ollamaLibrary: settings?.dataSources?.ollamaLibrary ?? true,
        apiDiscovery: settings?.dataSources?.apiDiscovery ?? true,
        localDiscovery: settings?.dataSources?.localDiscovery ?? true,
    }));

    // MCP + Skill registries default to the wired "available" sources.
    const [selectedMcpSources, setSelectedMcpSources] = useState<Record<string, boolean>>(() => {
        const m: Record<string, boolean> = {};
        getSourcesForSurface('onboarding', 'mcp').filter(s => s.isSelectable).forEach(s => { m[s.key] = settings?.mcpSources?.[s.key] ?? true; });
        return m;
    });
    const [selectedSkillSources, setSelectedSkillSources] = useState<Record<string, boolean>>(() => {
        const m: Record<string, boolean> = {};
        getSourcesForSurface('onboarding', 'skills').filter(s => s.isSelectable).forEach(s => { m[s.key] = settings?.skillSources?.[s.key] ?? true; });
        return m;
    });

    // ... (rest of state initialization)
    const [apiKeys, setApiKeys] = useState({
        artificialAnalysisApiKey: settings?.artificialAnalysisApiKey || '',
        gitHubToken: settings?.gitHubToken || '',
    });
    const [llmApiKeys, setLlmApiKeys] = useState<Record<string, string>>(() => {
        const initialKeys: Record<string, string> = {};
        if (settings?.apiConfig) {
            Object.entries(settings.apiConfig).forEach(([key, cfg]: [string, any]) => {
                if (cfg && cfg.apiKey) {
                    initialKeys[key] = cfg.apiKey;
                }
            });
        }
        return initialKeys;
    });
    const [availableLLMProviders, setAvailableLLMProviders] = useState<Array<{ key: string; name: string; model: string }>>([]);
    const [selectedLLMProvider, setSelectedLLMProvider] = useState<string>('');

    // Ollama State for Wizard
    const [ollamaStatus, setOllamaStatus] = useState<'unknown' | 'checking' | 'running' | 'down'>('unknown');
    const [ollamaModelCount, setOllamaModelCount] = useState<number>(0);
    const [ollamaModels, setOllamaModels] = useState<any[]>([]);
    const [selectedOllamaModel, setSelectedOllamaModel] = useState<string>('');
    const [enableOllama, setEnableOllama] = useState(true);

    const checkOllamaStatus = async () => {
        setOllamaStatus('checking');
        try {
            const result = await window.electronAPI?.proxyRequest?.({
                url: 'http://127.0.0.1:11434/api/tags',
                method: 'GET'
            });

            if (result?.success) {
                setOllamaStatus('running');
                const models = result.data.models || [];
                setOllamaModelCount(models.length);
                setOllamaModels(models);
                if (models.length > 0 && !selectedOllamaModel) {
                    setSelectedOllamaModel(models[0].name);
                }
            } else {
                setOllamaStatus('down');
            }
        } catch (e) {
            console.error('Ollama check failed:', e);
            setOllamaStatus('down');
        }
    };

    // Auto-check Ollama when reaching the step
    useEffect(() => {
        if (step === 2 && isOpen) {
            checkOllamaStatus();
        }
    }, [step, isOpen]);

    useBodyScrollLock(isOpen);

    const steps = useMemo(() => [
        { num: 1, label: t('onboarding.steps.sources') },
        { num: 2, label: t('onboarding.steps.localAI') },
        { num: 3, label: t('onboarding.steps.apiKeys') },
        { num: 4, label: t('onboarding.steps.discovery') },
        { num: 5, label: t('onboarding.steps.done') }
    ], [t]);

    const bgModal = 'border-border bg-bg text-text';
    const bgCard = 'border-border bg-card text-text';
    const bgInput = 'border-border bg-input text-text';

    const dataSources = useMemo(() => getSourcesForSurface('onboarding', 'models')
        .map(source => ({
            ...source,
            description: t(`onboarding.sourceDescs.${source.key}`, { defaultValue: source.description }),
            requiresKey: source.key === 'github' || source.key === 'artificialanalysis',
            keyUrl: source.key === 'github'
                ? 'https://github.com/settings/tokens'
                : source.key === 'artificialanalysis'
                    ? 'https://artificialanalysis.ai/documentation'
                    : undefined,
        })), [t]);
    const onboardingMcpSources = useMemo(() => getSourcesForSurface('onboarding', 'mcp'), []);
    const onboardingSkillSources = useMemo(() => getSourcesForSurface('onboarding', 'skills'), []);

    const getOnboardingSources = (category: EntitySourceCategory): DisplayEntitySource[] => {
        if (category === 'models') return dataSources;
        if (category === 'mcp') return onboardingMcpSources;
        return onboardingSkillSources;
    };

    const getSourceCategoryTitle = (category: EntitySourceCategory): string => {
        if (category === 'models') return t('entityTabs.models', { defaultValue: 'Models' });
        if (category === 'mcp') return t('entityTabs.mcp', { defaultValue: 'MCP Servers' });
        return t('entityTabs.skills', { defaultValue: 'Skills' });
    };

    const isOnboardingSourceSelected = (category: EntitySourceCategory, source: DisplayEntitySource): boolean => {
        if (!source.isSelectable) return false;
        if (category === 'models') return Boolean(selectedSources[source.key]);
        if (category === 'mcp') return Boolean(selectedMcpSources[source.key]);
        return Boolean(selectedSkillSources[source.key]);
    };

    const toggleOnboardingSource = (category: EntitySourceCategory, source: DisplayEntitySource) => {
        if (!source.isSelectable) return;
        if (category === 'models') {
            toggleSource(source.key);
        } else if (category === 'mcp') {
            setSelectedMcpSources(prev => ({ ...prev, [source.key]: !prev[source.key] }));
        } else {
            setSelectedSkillSources(prev => ({ ...prev, [source.key]: !prev[source.key] }));
        }
    };

    /**
     * Bulk-select / deselect every *available* source in the current onboarding
     * category. Planned sources stay disabled. Mirrors the Settings panel
     * behavior so users see the same controls in both surfaces.
     */
    const setAllOnboardingSources = (category: EntitySourceCategory, value: boolean) => {
        const selectableKeys = getOnboardingSources(category)
            .filter(source => source.isSelectable)
            .map(source => source.key);
        if (selectableKeys.length === 0) return;

        if (category === 'models') {
            // models uses the parent toggleSource() per-key — flip each that's
            // not already in the target state so we don't fight optimistic UI.
            selectableKeys.forEach(key => {
                if (Boolean(selectedSources[key]) !== value) toggleSource(key);
            });
        } else if (category === 'mcp') {
            setSelectedMcpSources(prev => {
                const next = { ...prev };
                selectableKeys.forEach(key => { next[key] = value; });
                return next;
            });
        } else {
            setSelectedSkillSources(prev => {
                const next = { ...prev };
                selectableKeys.forEach(key => { next[key] = value; });
                return next;
            });
        }
    };

    const allOnboardingSourcesAre = (category: EntitySourceCategory, value: boolean): boolean => {
        const selectable = getOnboardingSources(category).filter(s => s.isSelectable);
        if (selectable.length === 0) return true;
        return selectable.every(s => isOnboardingSourceSelected(category, s) === value);
    };

    // Don't render if not open
    if (!isOpen) return null;

    const sourcesRequiringKeys = dataSources.filter(s => s.requiresKey && selectedSources[s.key]);

    const handleComplete = () => {
        try {
            // Build updated apiConfig
            const updatedApiConfig = {
                ...settings.apiConfig,
                ollama: {
                    ...settings.apiConfig?.ollama,
                    enabled: enableOllama,
                    isLocal: true,
                    baseUrl: 'http://127.0.0.1:11434',
                    model: selectedOllamaModel,
                    protocol: 'ollama' as const,
                    name: 'Ollama (Local)'
                }
            };

            Object.entries(llmApiKeys).forEach(([provider, apiKey]) => {
                if (apiKey) {
                    const existing = updatedApiConfig[provider as keyof typeof updatedApiConfig] || {};
                    (updatedApiConfig as any)[provider] = {
                        ...existing,
                        apiKey,
                        enabled: true,
                    };
                }
            });

            // Save selected data sources and API keys with VERSION UPGRADE
            saveSettings({
                dataSources: selectedSources as any,
                mcpSources: { ...settings.mcpSources, ...selectedMcpSources },
                skillSources: { ...settings.skillSources, ...selectedSkillSources },
                artificialAnalysisApiKey: apiKeys.artificialAnalysisApiKey,
                gitHubToken: apiKeys.gitHubToken,
                apiConfig: updatedApiConfig,
                configVersion: 2 // Mark as updated to latest version
            });
        } catch (err) {
            console.error("Error completing onboarding:", err);
        } finally {
            onComplete();
        }
    };

    const toggleSource = (key: string) => {
        setSelectedSources(prev => ({ ...prev, [key]: !prev[key] }));
    };

    return (
        <div {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
            <div className={`w-full max-w-3xl max-h-[90vh] overflow-hidden rounded-2xl border ${bgModal} shadow-2xl`} onClick={(e) => e.stopPropagation()}>
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-border">
                    <div className="flex items-center gap-3">
                        <Database size={24} className="text-accent" />
                        <div>
                            <h2 className="text-xl font-semibold">{t('onboarding.welcome')}</h2>
                            <p className="text-sm text-zinc-500">{t('onboarding.subtitle')}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="rounded-lg p-2 hover:bg-zinc-800 transition-colors">
                        <X size={18} />
                    </button>
                </div>

                {/* Progress Indicator */}
                <div className="px-6 pt-4">
                    <div className="flex items-center justify-center">
                        {steps.map((s, idx) => (
                            <React.Fragment key={s.num}>
                                <div className="flex flex-col items-center">
                                    <div className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-medium transition-colors ${step >= s.num ? 'bg-accent text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                                        {s.num}
                                    </div>
                                    <span className="text-xs text-zinc-500 mt-2">{s.label}</span>
                                </div>
                                {idx < steps.length - 1 && (
                                    <div className={`h-1 w-8 mx-2 ${step > s.num ? 'bg-accent' : 'bg-zinc-800'}`} />
                                )}
                            </React.Fragment>
                        ))}
                    </div>
                </div>

                {/* Content */}
                <div className="p-6 overflow-y-auto max-h-[calc(90vh-240px)]">
                    {/* Step 1: Sources — split into clear Models / MCP / Skills sub-sections
                        so users see that all three entity tabs get configured here. */}
                    {step === 1 && (
                        <div className="space-y-6">
                            <div>
                                <h3 className="text-lg font-semibold mb-2">{t('onboarding.sourcesTitle')}</h3>
                                <p className="text-sm text-zinc-500 mb-4">{t('onboarding.sourcesDesc')}</p>
                            </div>

                            <div>
                                <SourceCategoryTabs activeCategory={activeSourceCategory} onChange={setActiveSourceCategory} />
                                <div
                                    id={`source-panel-${activeSourceCategory}`}
                                    role="tabpanel"
                                    className={`rounded-b-xl rounded-tr-xl border p-4 ${bgCard}`}
                                >
                                    {(() => {
                                        const summary = getSourceCategorySummary(activeSourceCategory);
                                        const activeSources = getOnboardingSources(activeSourceCategory);
                                        const sortedSources = [...activeSources].sort((a, b) => {
                                            if (a.isSelectable !== b.isSelectable) {
                                                return a.isSelectable ? -1 : 1;
                                            }
                                            if (a.isSelectable && b.isSelectable) {
                                                const aEnabled = isOnboardingSourceSelected(activeSourceCategory, a);
                                                const bEnabled = isOnboardingSourceSelected(activeSourceCategory, b);
                                                if (aEnabled !== bEnabled) {
                                                    return aEnabled ? -1 : 1;
                                                }
                                            }
                                            return a.label.localeCompare(b.label);
                                        });
                                        return (
                                            <>
                                                <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                                                    <div className="min-w-0">
                                                        <h4 className="font-medium">{getSourceCategoryTitle(activeSourceCategory)}</h4>
                                                        <p className="mt-1 text-xs text-zinc-500">
                                                            Dedupe: {summary.dedupeStrategy}
                                                        </p>
                                                    </div>
                                                    <div className="flex flex-shrink-0 flex-col items-start gap-2 md:items-end">
                                                        {/* Bulk select/deselect the available sources in this category.
                                                            Mirrors the Settings panel; planned sources are untouched. */}
                                                        <div className="flex items-center gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => setAllOnboardingSources(activeSourceCategory, true)}
                                                                disabled={allOnboardingSourcesAre(activeSourceCategory, true)}
                                                                className="rounded-md px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-accent/10 hover:text-accent disabled:pointer-events-none disabled:opacity-40"
                                                            >
                                                                {t('settings.dataSources.selectAll', { defaultValue: 'Select all' })}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setAllOnboardingSources(activeSourceCategory, false)}
                                                                disabled={allOnboardingSourcesAre(activeSourceCategory, false)}
                                                                className="rounded-md px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-accent/10 hover:text-accent disabled:pointer-events-none disabled:opacity-40"
                                                            >
                                                                {t('settings.dataSources.selectNone', { defaultValue: 'Select none' })}
                                                            </button>
                                                        </div>
                                                        <div className="flex flex-wrap gap-1.5 text-[11px] md:justify-end">
                                                            <span className="rounded bg-accent/15 px-2 py-1 text-accent">{summary.available} ready</span>
                                                            <span className="rounded bg-zinc-900 px-2 py-1 text-zinc-500">{summary.planned} planned</span>
                                                            <span className="rounded bg-zinc-900 px-2 py-1 text-zinc-500">{summary.total} total</span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                    {sortedSources.map(source => {
                                                        const isSelected = isOnboardingSourceSelected(activeSourceCategory, source);
                                                        return (
                                                            <button
                                                                key={source.key}
                                                                disabled={!source.isSelectable}
                                                                onClick={() => toggleOnboardingSource(activeSourceCategory, source)}
                                                                className={`p-4 rounded-lg border-2 text-left transition-all duration-200 ${!source.isSelectable ? 'border-zinc-800 bg-zinc-900/30 opacity-60 cursor-not-allowed' : isSelected ? 'border-accent bg-accent/10' : 'border-zinc-700 hover:border-zinc-500 bg-zinc-900/50'}`}
                                                            >
                                                                <div className="flex items-start justify-between">
                                                                    <div className="flex-1 min-w-0">
                                                                        <div className={`font-semibold text-sm flex items-center gap-2 ${isSelected ? 'text-white' : 'text-zinc-200'}`}>
                                                                            {source.label}
                                                                            {!source.isSelectable && (
                                                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-500 uppercase tracking-wide">
                                                                                    {t('settings.dataSources.soon', { defaultValue: 'Soon' })}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                        <div className={`text-xs mt-1 ${isSelected ? 'text-zinc-300' : 'text-zinc-500'}`}>{source.description}</div>
                                                                    </div>
                                                                    {isSelected && <CheckCircle size={16} className="text-accent" />}
                                                                </div>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </>
                                        );
                                    })()}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Step 2: Local AI (Ollama) */}
                    {step === 2 && (
                        <div className="space-y-6">
                            <div>
                                <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
                                    <Cpu size={20} className="text-amber-500" />
                                    {t('onboarding.localAITitle')}
                                </h3>
                                <div className="text-sm text-zinc-500 space-y-2">
                                    <p>
                                        {t('onboarding.localAIDesc')}
                                    </p>
                                </div>
                            </div>

                            <div className={`rounded-xl border p-4 ${bgCard}`}>
                                <div className="flex items-center justify-between mb-4">
                                    <div className="flex items-center gap-3">
                                        <div className="relative flex items-center justify-center">
                                            <input
                                                type="checkbox"
                                                checked={enableOllama}
                                                onChange={(e) => setEnableOllama(e.target.checked)}
                                                className="sr-only"
                                            />
                                            <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${enableOllama ? 'bg-accent border-accent' : 'border-zinc-600'}`}>
                                                {enableOllama && <CheckCircle size={14} className="text-white" />}
                                            </div>
                                        </div>
                                        <div>
                                            <h4 className="font-medium text-lg">{t('onboarding.enableOllama')}</h4>
                                            <p className="text-xs text-zinc-500">Connect to local Ollama instance (127.0.0.1:11434)</p>
                                        </div>
                                    </div>
                                </div>

                                {enableOllama && (
                                    <div className="bg-zinc-900/50 rounded-lg p-4 border border-zinc-800 ml-9">
                                        <div className="flex items-center justify-between mb-3">
                                            <span className="text-sm font-medium text-zinc-300">{t('onboarding.ollamaStatus')}</span>
                                            <div className="flex items-center gap-2">
                                                {ollamaStatus === 'checking' && <span className="text-xs text-yellow-500 animate-pulse">{t('onboarding.ollamaChecking')}</span>}
                                                {ollamaStatus === 'running' && <span className="flex items-center gap-1 text-xs text-green-400"><CheckCircle size={12} /> {t('onboarding.ollamaRunning')}</span>}
                                                {ollamaStatus === 'down' && <span className="flex items-center gap-1 text-xs text-red-400"><AlertCircle size={12} /> {t('onboarding.ollamaDown')}</span>}
                                                <button onClick={checkOllamaStatus} className="p-1 hover:bg-zinc-700 rounded text-zinc-400">
                                                    <RefreshCw size={14} className={ollamaStatus === 'checking' ? 'animate-spin' : ''} />
                                                </button>
                                            </div>
                                        </div>

                                        {ollamaStatus === 'running' && ollamaModelCount > 0 && (
                                            <div className="mb-4">
                                                <label className="block text-xs font-medium text-zinc-400 mb-1">Select Model for Validation</label>
                                                <select
                                                    value={selectedOllamaModel}
                                                    onChange={(e) => setSelectedOllamaModel(e.target.value)}
                                                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-accent"
                                                >
                                                    {ollamaModels.map((m: any) => (
                                                        <option key={m.name} value={m.name}>
                                                            {m.name} ({m.details?.parameter_size || 'Unknown'})
                                                        </option>
                                                    ))}
                                                </select>
                                                <p className="text-[10px] text-zinc-500 mt-1">
                                                    This model will be used for local translation and metadata validation.
                                                </p>
                                            </div>
                                        )}

                                        {ollamaStatus === 'down' && (
                                            <div className="text-sm text-zinc-400 mb-2 p-3 bg-red-900/10 border border-red-900/30 rounded">
                                                <p className="mb-2 font-medium text-red-400">Ollama is not running or installed.</p>
                                                <div className="flex gap-2">
                                                    <button
                                                        onClick={() => window.electronAPI?.openExternal('https://ollama.com/download')}
                                                        className="text-xs bg-white text-black font-semibold px-4 py-2 rounded hover:bg-gray-200 transition-colors"
                                                    >
                                                        Download Installer
                                                    </button>
                                                    <button
                                                        onClick={checkOllamaStatus}
                                                        className="text-xs bg-zinc-800 text-white px-4 py-2 rounded hover:bg-zinc-700 transition-colors"
                                                    >
                                                        Run & Check Again
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {ollamaStatus === 'running' && ollamaModelCount === 0 && (
                                            <div className="text-sm mb-2 p-3 bg-yellow-900/10 border border-yellow-900/30 rounded text-yellow-200">
                                                <p className="mb-2 font-medium">Service running, but no models found.</p>
                                                <div className="bg-black/50 p-2 rounded border border-yellow-900/30 font-mono text-xs select-all text-zinc-300 mb-2">
                                                    ollama pull llama3
                                                </div>
                                                <p className="text-xs opacity-70">Run this in your terminal to get the recommended model.</p>
                                            </div>
                                        )}

                                        {ollamaStatus === 'running' && ollamaModelCount > 0 && (
                                            <div className="p-3 bg-green-900/10 border border-green-900/30 rounded">
                                                <div className="text-sm text-green-400 font-medium flex items-center gap-2">
                                                    <CheckCircle size={16} />
                                                    {t('onboarding.ollamaReady')}
                                                </div>
                                                <p className="text-xs text-green-500/70 mt-1">{t('onboarding.ollamaFoundModels', { count: ollamaModelCount })}</p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Step 3: API Keys (Optional) */}
                    {step === 3 && (
                        <div className="space-y-4">
                            <div>
                                <h3 className="text-lg font-semibold mb-2">{t('onboarding.apiKeysTitle')}</h3>
                                <p className="text-sm text-zinc-500 mb-4">
                                    {sourcesRequiringKeys.length > 0
                                        ? t('onboarding.apiKeysDesc')
                                        : t('onboarding.apiKeys.noneNeeded')}
                                </p>
                            </div>

                            {sourcesRequiringKeys.length > 0 ? (
                                <div className="space-y-4">
                                    {sourcesRequiringKeys.map((source) => (
                                        <div key={source.key} className={`rounded-xl border p-4 ${bgCard}`}>
                                            <div className="flex items-start gap-3 mb-3">
                                                <Key size={20} className="text-accent mt-0.5" />
                                                <div className="flex-1">
                                                    <h4 className="font-medium">{source.label}</h4>
                                                    <p className="text-sm text-zinc-500 mt-1">
                                                        {source.description}
                                                    </p>
                                                </div>
                                            </div>

                                            {source.key === 'github' && (
                                                <>
                                                    <input
                                                        type="password"
                                                        value={apiKeys.gitHubToken}
                                                        onChange={(e) => setApiKeys({ ...apiKeys, gitHubToken: e.target.value })}
                                                        placeholder="ghp_..."
                                                        className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm font-mono mb-2`}
                                                    />
                                                    <p className="text-xs text-zinc-500">
                                                        {t('onboarding.apiKeys.githubHint')}{' '}
                                                        <a
                                                            href={source.keyUrl}
                                                            onClick={(e) => handleExternalLink(e, source.keyUrl!)}
                                                            className="text-accent hover:underline cursor-pointer"
                                                        >
                                                            {t('onboarding.apiKeys.getToken')}
                                                        </a>
                                                    </p>
                                                </>
                                            )}

                                            {source.key === 'artificialanalysis' && (
                                                <>
                                                    <input
                                                        type="password"
                                                        value={apiKeys.artificialAnalysisApiKey}
                                                        onChange={(e) => setApiKeys({ ...apiKeys, artificialAnalysisApiKey: e.target.value })}
                                                        placeholder="aa_..."
                                                        className={`w-full rounded-lg border ${bgInput} px-3 py-2 text-sm font-mono mb-2`}
                                                    />
                                                    <p className="text-xs text-zinc-500">
                                                        {t('onboarding.apiKeys.aaHint')}{' '}
                                                        <a
                                                            href={source.keyUrl}
                                                            onClick={(e) => handleExternalLink(e, source.keyUrl!)}
                                                            className="text-accent hover:underline cursor-pointer"
                                                        >
                                                            {t('onboarding.apiKeys.getFreeKey')}
                                                        </a>
                                                    </p>
                                                </>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className={`rounded-xl border p-6 ${bgCard} text-center`}>
                                    <CheckCircle size={48} className="text-green-500 mx-auto mb-3" />
                                    <p className="text-sm text-zinc-500">
                                        {t('onboarding.apiKeys.allReady')}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Step 4: AI Validation - LLM API Keys */}
                    {step === 4 && (
                        <div className="space-y-4">
                            <div>
                                <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
                                    {t('onboarding.discovery.title')}
                                    <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-400 rounded-full uppercase">{t('onboarding.discovery.alpha')}</span>
                                </h3>
                                <p className="text-sm text-zinc-500 mb-4">
                                    {t('onboarding.discovery.desc')}
                                </p>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                                    <div className={`p-4 rounded-lg border border-zinc-700 bg-zinc-900/30`}>
                                        <label className="flex items-start gap-3 cursor-pointer">
                                            <div className="relative flex items-center mt-0.5">
                                                <input
                                                    type="checkbox"
                                                    checked={selectedSources.apiDiscovery}
                                                    onChange={() => toggleSource('apiDiscovery')}
                                                    className="sr-only"
                                                />
                                                <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${selectedSources.apiDiscovery
                                                    ? 'bg-accent border-accent'
                                                    : 'border-zinc-600 bg-zinc-800'
                                                    }`}>
                                                    {selectedSources.apiDiscovery && <CheckCircle size={12} className="text-white" />}
                                                </div>
                                            </div>
                                            <div className="flex-1">
                                                <div className={`text-sm font-medium ${selectedSources.apiDiscovery ? 'text-white' : 'text-zinc-300'}`}>
                                                    {t('onboarding.discovery.apiTitle', 'AI Cloud Discovery')}
                                                </div>
                                                <div className="text-xs text-zinc-500 mt-0.5">
                                                    {t('onboarding.discovery.apiDesc', 'Discover new models using AI providers.')}
                                                </div>
                                            </div>
                                        </label>
                                    </div>

                                    <div className={`p-4 rounded-lg border border-zinc-700 bg-zinc-900/30`}>
                                        <label className="flex items-start gap-3 cursor-pointer">
                                            <div className="relative flex items-center mt-0.5">
                                                <input
                                                    type="checkbox"
                                                    checked={selectedSources.localDiscovery}
                                                    onChange={() => toggleSource('localDiscovery')}
                                                    className="sr-only"
                                                />
                                                <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${selectedSources.localDiscovery
                                                    ? 'bg-accent border-accent'
                                                    : 'border-zinc-600 bg-zinc-800'
                                                    }`}>
                                                    {selectedSources.localDiscovery && <CheckCircle size={12} className="text-white" />}
                                                </div>
                                            </div>
                                            <div className="flex-1">
                                                <div className={`text-sm font-medium ${selectedSources.localDiscovery ? 'text-white' : 'text-zinc-300'}`}>
                                                    {t('onboarding.discovery.localTitle', 'Local Discovery')}
                                                </div>
                                                <div className="text-xs text-zinc-500 mt-0.5">
                                                    {t('onboarding.discovery.localDesc', 'Find models installed on your machine.')}
                                                </div>
                                            </div>
                                        </label>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {[
                                    { key: 'anthropic', name: 'Anthropic', placeholder: 'sk-ant-...', model: 'Claude' },
                                    { key: 'openai', name: 'OpenAI', placeholder: 'sk-...', model: 'GPT-4' },
                                    { key: 'google', name: 'Google', placeholder: 'AIza...', model: 'Gemini' },
                                    { key: 'deepseek', name: 'DeepSeek', placeholder: 'sk-...', model: 'DeepSeek' },
                                ].map((provider) => {
                                    const hasKey = !!(llmApiKeys[provider.key] || settings.apiConfig?.[provider.key as keyof typeof settings.apiConfig]?.apiKey);
                                    return (
                                        <div
                                            key={provider.key}
                                            className={`p-4 rounded-lg border-2 transition-all duration-200 ${hasKey
                                                ? 'border-accent bg-accent/10'
                                                : 'border-zinc-700 bg-zinc-900/50'
                                                }`}
                                        >
                                            <div className="flex items-center justify-between mb-2">
                                                <div className={`font-semibold text-sm ${hasKey ? 'text-white' : 'text-zinc-200'}`}>
                                                    {provider.name}
                                                </div>
                                                {hasKey && (
                                                    <CheckCircle size={16} className="text-green-500" />
                                                )}
                                            </div>
                                            <div className={`text-xs mb-2 ${hasKey ? 'text-zinc-300' : 'text-zinc-500'}`}>
                                                {provider.model}
                                            </div>
                                            <input
                                                type="password"
                                                value={llmApiKeys[provider.key] || ''}
                                                onChange={(e) => setLlmApiKeys(prev => ({ ...prev, [provider.key]: e.target.value }))}
                                                placeholder={provider.placeholder}
                                                className={`w-full rounded border ${bgInput} px-2 py-1.5 text-xs font-mono`}
                                            />
                                        </div>
                                    );
                                })}
                            </div>

                            <p className="text-xs text-zinc-600 text-center mt-4">
                                {t('onboarding.discovery.skip')}
                            </p>
                        </div>
                    )}

                    {/* Step 5: Complete */}
                    {step === 5 && (
                        <div className="space-y-4">
                            <div className="text-center py-8">
                                <CheckCircle size={64} className="text-green-500 mx-auto mb-4" />
                                <h3 className="text-xl font-semibold mb-2">{t('onboarding.completionTitle')}</h3>
                                <p className="text-sm text-zinc-500 mb-6">
                                    {t('onboarding.completionDesc')}
                                </p>

                                <div className={`rounded-xl border p-4 ${bgCard} text-left max-w-md mx-auto`}>
                                    <h4 className="font-medium mb-2">{t('onboarding.selectedSources', { defaultValue: 'Selected Sources' })} <span className="text-xs opacity-60">— {t('entityTabs.models', { defaultValue: 'Models' })}</span></h4>
                                    <ul className="text-sm text-zinc-500 space-y-1">
                                        {Object.entries(selectedSources)
                                            .filter(([key, enabled]) => enabled && key !== 'apiDiscovery' && key !== 'localDiscovery')
                                            .map(([key]) => {
                                                const source = dataSources.find(s => s.key === key);
                                                if (!source) return null;
                                                return (
                                                    <li key={key} className="flex items-center gap-2">
                                                        <CheckCircle size={14} className="text-green-500" />
                                                        {source.label} <span className="text-xs opacity-70">({t('onboarding.status.readyToSync')})</span>
                                                    </li>
                                                );
                                            })}
                                    </ul>

                                    {(() => {
                                        const selectedMcp = onboardingMcpSources.filter(s => s.isSelectable && selectedMcpSources[s.key]);
                                        if (selectedMcp.length === 0) return null;
                                        return (
                                            <>
                                                <h4 className="font-medium mb-2 mt-4">{t('onboarding.selectedSources', { defaultValue: 'Selected Sources' })} <span className="text-xs opacity-60">— {t('entityTabs.mcp', { defaultValue: 'MCP Servers' })}</span></h4>
                                                <ul className="text-sm text-zinc-500 space-y-1">
                                                    {selectedMcp.map(source => (
                                                        <li key={source.key} className="flex items-center gap-2">
                                                            <CheckCircle size={14} className="text-green-500" />
                                                            {source.label} <span className="text-xs opacity-70">({t('onboarding.status.readyToSync')})</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </>
                                        );
                                    })()}

                                    {(() => {
                                        const selectedSkill = onboardingSkillSources.filter(s => s.isSelectable && selectedSkillSources[s.key]);
                                        if (selectedSkill.length === 0) return null;
                                        return (
                                            <>
                                                <h4 className="font-medium mb-2 mt-4">{t('onboarding.selectedSources', { defaultValue: 'Selected Sources' })} <span className="text-xs opacity-60">— {t('entityTabs.skills', { defaultValue: 'Skills' })}</span></h4>
                                                <ul className="text-sm text-zinc-500 space-y-1">
                                                    {selectedSkill.map(source => (
                                                        <li key={source.key} className="flex items-center gap-2">
                                                            <CheckCircle size={14} className="text-green-500" />
                                                            {source.label} <span className="text-xs opacity-70">({t('onboarding.status.readyToSync')})</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </>
                                        );
                                    })()}

                                    {enableOllama && (
                                        <>
                                            <h4 className="font-medium mb-2 mt-4">{t('onboarding.localAIStatus')}</h4>
                                            <div className="text-sm text-zinc-500 flex items-center gap-2">
                                                {ollamaStatus === 'running' ? (
                                                    <CheckCircle size={14} className="text-green-500" />
                                                ) : (
                                                    <AlertCircle size={14} className="text-amber-500" />
                                                )}
                                                Ollama ({ollamaStatus === 'running' ? t('onboarding.status.connected') : t('onboarding.status.notConnected')})
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between p-6 border-t border-border">
                    <button
                        onClick={() => setStep(Math.max(1, step - 1))}
                        disabled={step === 1}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${step === 1
                            ? 'opacity-40 cursor-not-allowed'
                            : 'hover:bg-zinc-800'
                            }`}
                    >
                        <ArrowLeft size={16} />
                        {t('onboarding.back')}
                    </button>

                    <div className="flex gap-2">
                        <button
                            onClick={onClose}
                            className="px-4 py-2 rounded-lg font-medium hover:bg-zinc-800 transition-colors"
                        >
                            {t('onboarding.skip')}
                        </button>

                        {step < 5 ? (
                            <button
                                onClick={() => setStep(step + 1)}
                                className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium bg-accent hover:bg-accent-dark text-white transition-colors"
                            >
                                {t('onboarding.next')}
                                <ArrowRight size={16} />
                            </button>
                        ) : (
                            <button
                                onClick={handleComplete}
                                className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium bg-accent hover:bg-accent-dark text-white transition-colors"
                            >
                                <CheckCircle size={16} />
                                {t('onboarding.startSyncing')}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div >
    );
}
