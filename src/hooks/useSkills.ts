import { useCallback, useEffect, useRef, useState } from 'react';
import { Skill } from '../types';
import { fetchOfficialPluginsMarketplace } from '../services/api/fetchers/skills/plugins-marketplace';
import { fetchAnthropicSkills } from '../services/api/fetchers/skills/anthropic-skills';
import { fetchCoworkPlugins } from '../services/api/fetchers/skills/cowork-plugins';
import { fetchSkillsFromGitHubTopics, SYSTEM_PROMPTS_PROFILE } from '../services/api/fetchers/skills/github-skills';
import { CLINE_RULES_SOURCE, CURSOR_RULES_SOURCE, fetchRuleDirSkills } from '../services/api/fetchers/skills/github-rule-dirs';
import { fetchGooseExtensions } from '../services/api/fetchers/skills/goose-extensions';
import { fetchHuggingFaceSkills } from '../services/api/fetchers/skills/huggingface-skills';
import { fetchAiderConventions, fetchCursorRulePack } from '../services/api/fetchers/skills/rule-packs';
import { fetchChatGptPrompts } from '../services/api/fetchers/skills/chatgpt-prompts';
import { fetchAgentSkillsTo, fetchSkillsDirectory } from '../services/api/fetchers/skills/skill-directories';
import { SKILL_SOURCES } from '../services/sources/entitySources';
import { useSettings } from '../context/SettingsContext';
import { appendSkills, mergeSkillRecords, restoreSkills } from '../utils/entityMerge';
import { insertById } from '../utils/recordEdits';
import { noteConfirmed } from '../services/recordHistory';
import { useBatchedMerge, useEntityList } from './useEntityStore';
import { useIgnoreList } from './useIgnoreList';
import { useListBackup } from './useBackup';
import { safeText } from '../i18n/safeText';
import { isHostedBuild } from '../utils/hosted';

const AVAILABLE_SKILL_KEYS = new Set(
    SKILL_SOURCES.filter(source => source.status === 'available').map(source => source.key)
);

const STORAGE_KEY = 'aiModelDB_skills';
const META_KEY = 'aiModelDB_skillsMeta';

interface SkillsMeta {
    lastSync: string | null;
    lastError?: string | null;
}

interface SyncProgress {
    fetched: number;
    page: number;
    source: string;
}

/**
 * Per-tab controller for the Skills entity. Mirrors useMCPServers exactly —
 * separate localStorage keys (aiModelDB_skills / aiModelDB_skillsMeta),
 * user-edit/favorite protection on merge, abortable streaming sync.
 */
export function useSkills() {
    const { settings } = useSettings();
    const { items: skills, setItems: setSkillsState, isLoading, persistError, loadError, startEmpty } = useEntityList<Skill>(STORAGE_KEY, restoreSkills);
    const { ignore, restore, withoutIgnored } = useIgnoreList('ignoredSkills');

    const [meta, setMetaState] = useState<SkillsMeta>(() => {
        try {
            const raw = localStorage.getItem(META_KEY);
            if (raw) return JSON.parse(raw) as SkillsMeta;
        } catch { /* fall through */ }
        return { lastSync: null };
    });

    const backUp = useListBackup('skill');
    const [isSyncing, setIsSyncing] = useState(false);
    const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null);
    const abortRef = useRef<AbortController | null>(null);

    useEffect(() => {
        try { localStorage.setItem(META_KEY, JSON.stringify(meta)); }
        catch { /* non-fatal */ }
    }, [meta]);

    /** Merge incoming skills by id; preserve user edits + favorites. Skills the user deleted are left out. */
    const { enqueue: enqueueSkills, flush: flushSkills } = useBatchedMerge<Skill>(
        setSkillsState,
        (existing, incoming) => appendSkills(existing, withoutIgnored(incoming))
    );

    const mergeSkills = useCallback((incoming: Skill[]) => {
        noteConfirmed('skills', incoming);
        enqueueSkills(incoming);
    }, [enqueueSkills]);

    /** Manual import: the user asked for these, also when they deleted one of them before. */
    const importSkills = useCallback((incoming: Skill[]) => {
        restore(incoming);
        setSkillsState(prev => appendSkills(prev, incoming));
    }, [restore, setSkillsState]);

    /** Pull from the official Claude plugins marketplace. */
    const syncOfficialMarketplace = useCallback(async () => {
        if (isSyncing) return;
        setIsSyncing(true);
        setSyncProgress({ fetched: 0, page: 0, source: 'claude-plugins-official' });

        const controller = new AbortController();
        abortRef.current = controller;

        try {
            let fetchedTotal = 0;
            await fetchOfficialPluginsMarketplace({
                abortSignal: controller.signal,
                onPage: (pageSkills, pageIndex) => {
                    fetchedTotal += pageSkills.length;
                    mergeSkills(pageSkills);
                    setSyncProgress({ fetched: fetchedTotal, page: pageIndex + 1, source: 'claude-plugins-official' });
                },
            });
            flushSkills();
            setMetaState({ lastSync: new Date().toISOString(), lastError: null });
        } catch (e: unknown) {
            const message = e instanceof Error ? e.message : String(e);
            console.error('[Skills] Sync error:', message);
            setMetaState(prev => ({ ...prev, lastError: message }));
        } finally {
            setIsSyncing(false);
            setSyncProgress(null);
            abortRef.current = null;
        }
    }, [isSyncing, mergeSkills, flushSkills]);

    const syncAll = useCallback(async () => {
        if (isSyncing || isHostedBuild()) return; // offline web build: no sync
        setIsSyncing(true);

        const controller = new AbortController();
        abortRef.current = controller;
        const skillSources = settings.skillSources || {};
        const gitHubToken = settings.gitHubToken || undefined;

        let totalFetched = 0;
        const errors: string[] = [];
        /** For a source that got part of its list: what came in stays, and the sync says what is missing. */
        const warnFrom = (key: string) => (message: string) => { errors.push(`${key}: ${message}`); };
        const setSourceProgress = (source: string, page: number) => {
            setSyncProgress({ fetched: totalFetched, page, source });
        };

        const runOfficialMarketplace = async () => {
            setSourceProgress('claude-plugins-official', 0);
            await fetchOfficialPluginsMarketplace({
                abortSignal: controller.signal,
                onPage: (pageSkills, pageIndex) => {
                    totalFetched += pageSkills.length;
                    mergeSkills(pageSkills);
                    setSourceProgress('claude-plugins-official', pageIndex + 1);
                },
            });
        };

        const runAnthropicSkills = async () => {
            setSourceProgress('anthropic-skills', 0);
            await fetchAnthropicSkills({
                abortSignal: controller.signal,
                onPage: (pageSkills, pageIndex) => {
                    totalFetched += pageSkills.length;
                    mergeSkills(pageSkills);
                    setSourceProgress('anthropic-skills', pageIndex + 1);
                },
            });
        };

        const runCoworkPlugins = async () => {
            setSourceProgress('cowork-plugins', 0);
            await fetchCoworkPlugins({
                abortSignal: controller.signal,
                onPage: (pageSkills, pageIndex) => {
                    totalFetched += pageSkills.length;
                    mergeSkills(pageSkills);
                    setSourceProgress('cowork-plugins', pageIndex + 1);
                },
            });
        };

        const runGitHubSkills = async () => {
            setSourceProgress('github-skills', 0);
            const found = await fetchSkillsFromGitHubTopics({
                gitHubToken,
                abortSignal: controller.signal,
                onWarning: warnFrom('github-skills'),
            });
            if (found.length > 0) {
                totalFetched += found.length;
                mergeSkills(found);
            }
            setSourceProgress('github-skills', 1);
        };

        /** Runner for a source that returns its whole list in one call. */
        const runList = (source: string, fetchList: () => Promise<Skill[]>) => async () => {
            setSourceProgress(source, 0);
            const found = await fetchList();
            if (found.length > 0) {
                totalFetched += found.length;
                mergeSkills(found);
            }
            setSourceProgress(source, 1);
        };
        const signal = controller.signal;

        const runners: Array<[string, () => Promise<void>]> = [
            ['claude-plugins-official', runOfficialMarketplace],
            ['anthropic-skills', runAnthropicSkills],
            ['cowork-plugins', runCoworkPlugins],
            ['huggingface-skills', runList('huggingface-skills', () => fetchHuggingFaceSkills({ gitHubToken, abortSignal: signal, onWarning: warnFrom('huggingface-skills') }))],
            ['github-skills', runGitHubSkills],
            ['goose-extensions', runList('goose-extensions', () => fetchGooseExtensions({ abortSignal: signal }))],
            ['awesome-cursorrules', runList('awesome-cursorrules', () => fetchRuleDirSkills(CURSOR_RULES_SOURCE, { gitHubToken, abortSignal: signal }))],
            ['cline-rules', runList('cline-rules', () => fetchRuleDirSkills(CLINE_RULES_SOURCE, { gitHubToken, abortSignal: signal }))],
            ['system-prompts-github', runList('system-prompts-github', () => fetchSkillsFromGitHubTopics({ gitHubToken, abortSignal: signal, profile: SYSTEM_PROMPTS_PROFILE, onWarning: warnFrom('system-prompts-github') }))],
            ['aider-conventions', runList('aider-conventions', () => fetchAiderConventions({ gitHubToken, abortSignal: signal }))],
            ['cursor-rules-awesome', runList('cursor-rules-awesome', () => fetchCursorRulePack({ abortSignal: signal }))],
            ['awesome-chatgpt-prompts', runList('awesome-chatgpt-prompts', () => fetchChatGptPrompts({ abortSignal: signal }))],
            ['skills-directory', runList('skills-directory', () => fetchSkillsDirectory({ abortSignal: signal, onWarning: warnFrom('skills-directory') }))],
            ['agentskills-to', runList('agentskills-to', () => fetchAgentSkillsTo({ abortSignal: signal, onWarning: warnFrom('agentskills-to') }))],
        ];

        try {
            if (!await backUp(skills, safeText('settings.history.beforeSync', 'Backup before a sync'), controller.signal)) return;
            for (const [key, run] of runners) {
                if (controller.signal.aborted) break;
                if (!AVAILABLE_SKILL_KEYS.has(key)) continue;
                if (skillSources[key] === false) continue;
                try {
                    await run();
                } catch (err) {
                    const message = err instanceof Error ? err.message : String(err);
                    console.error(`[Skills] Source "${key}" failed:`, message);
                    errors.push(`${key}: ${message}`);
                } finally {
                    flushSkills();
                }
            }
            setMetaState(prev => ({
                ...prev,
                lastSync: new Date().toISOString(),
                lastError: errors.length > 0 ? errors.join(' | ') : null,
            }));
        } finally {
            setIsSyncing(false);
            setSyncProgress(null);
            abortRef.current = null;
        }
    }, [isSyncing, skills, backUp, mergeSkills, flushSkills, settings.skillSources, settings.gitHubToken]);

    const cancelSync = useCallback(() => {
        if (abortRef.current) abortRef.current.abort();
    }, []);

    const toggleFavorite = useCallback((id: string) => {
        setSkillsState(prev => prev.map(s => (s.id === id ? { ...s, isFavorite: !s.isFavorite } : s)));
    }, [setSkillsState]);

    const deleteSkill = useCallback((id: string) => {
        ignore([skills.find(s => s.id === id) ?? { id }]);
        setSkillsState(prev => prev.filter(s => s.id !== id));
    }, [ignore, skills, setSkillsState]);

    /** Undo for `deleteSkill`: puts the record back and lets syncs update it again. */
    const restoreSkill = useCallback((skill: Skill) => {
        restore([skill]);
        setSkillsState(prev => insertById(prev, [skill], mergeSkillRecords));
    }, [restore, setSkillsState]);

    const clearAll = useCallback(() => {
        setSkillsState([]);
        setMetaState({ lastSync: null });
    }, [setSkillsState]);

    const exportSkills = useCallback(() => {
        try {
            const blob = new Blob([JSON.stringify(skills, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `skills-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error('[Skills] Export failed:', e);
        }
    }, [skills]);

    return {
        skills,
        isLoading,
        persistError,
        loadError,
        startEmpty,
        meta,
        isSyncing,
        syncProgress,
        syncOfficialMarketplace,
        syncAll,
        cancelSync,
        toggleFavorite,
        deleteSkill,
        restoreSkill,
        clearAll,
        exportSkills,
        mergeSkills: importSkills,
        /** Replaces the list in one step (agent writes over MCP, already merged). */
        setSkills: setSkillsState,
    };
}
