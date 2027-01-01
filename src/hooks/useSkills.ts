import { useCallback, useEffect, useRef, useState } from 'react';
import { Skill } from '../types';
import { SKILL_SOURCES } from '../services/sources/entitySources';
import { useSettings } from '../context/SettingsContext';
import { appendSkills, mergeSkillRecords, restoreSkills as restoreStoredSkills } from '../utils/entityMerge';
import { insertById } from '../utils/recordEdits';
import { noteConfirmed } from '../services/recordHistory';
import { runEntitySources, type EntitySyncProgress } from '../services/sync/runEntitySources';
import { skillSourceJobs } from '../services/sync/skillSourceJobs';
import { useBatchedMerge, useEntityList } from './useEntityStore';
import { useIgnoreList } from './useIgnoreList';
import { useListBackup } from './useBackup';
import { safeText } from '../i18n/safeText';
import { isHostedBuild } from '../utils/hosted';

const STORAGE_KEY = 'aiModelDB_skills';
const META_KEY = 'aiModelDB_skillsMeta';

interface SkillsMeta {
    lastSync: string | null;
    lastError?: string | null;
}

/**
 * Per-tab controller for the Skills entity. Mirrors useMCPServers exactly —
 * separate localStorage keys (aiModelDB_skills / aiModelDB_skillsMeta),
 * user-edit/favorite protection on merge, abortable streaming sync.
 */
export function useSkills() {
    const { settings } = useSettings();
    const { items: skills, setItems: setSkillsState, isLoading, loadError, startEmpty } = useEntityList<Skill>(STORAGE_KEY, restoreStoredSkills);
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
    const [syncProgress, setSyncProgress] = useState<EntitySyncProgress | null>(null);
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

    /** Runs every Skills source that is switched on. See runEntitySources for the order and the limits. */
    const syncAll = useCallback(async () => {
        if (isSyncing || isHostedBuild()) return; // offline web build: no sync
        setIsSyncing(true);

        const controller = new AbortController();
        abortRef.current = controller;
        const { signal } = controller;
        try {
            if (!await backUp(skills, safeText('settings.history.beforeSync', 'Backup before a sync'), signal)) return;
            const errors = await runEntitySources<Skill>({
                jobs: skillSourceJobs(signal, settings.gitHubToken || undefined),
                catalog: SKILL_SOURCES,
                switches: settings.skillSources || {},
                signal,
                onRecords: mergeSkills,
                onSourceDone: flushSkills,
                onProgress: setSyncProgress,
            });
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

    const deleteSkills = useCallback((doomed: Skill[]) => {
        const ids = new Set(doomed.map(skill => skill.id));
        ignore(doomed);
        setSkillsState(prev => prev.filter(s => !ids.has(s.id)));
    }, [ignore, setSkillsState]);

    /** Undo for `deleteSkills`: puts the records back and lets syncs update them again. */
    const restoreSkills = useCallback((deleted: Skill[]) => {
        restore(deleted);
        setSkillsState(prev => insertById(prev, deleted, mergeSkillRecords));
    }, [restore, setSkillsState]);

    const clearAll = useCallback(() => {
        setSkillsState([]);
        setMetaState({ lastSync: null });
    }, [setSkillsState]);

    return {
        skills,
        isLoading,
        loadError,
        startEmpty,
        meta,
        isSyncing,
        syncProgress,
        syncAll,
        cancelSync,
        toggleFavorite,
        deleteSkills,
        restoreSkills,
        clearAll,
        mergeSkills: importSkills,
        /** Replaces the list in one step (agent writes over MCP, already merged). */
        setSkills: setSkillsState,
    };
}
