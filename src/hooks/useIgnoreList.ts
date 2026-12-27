/**
 * The list of records the user deleted, which a sync must not bring back.
 * One list each for models, MCP servers and skills, kept in Settings.
 *
 * Entries are record ids. Older versions stored a model's URL instead; those
 * entries still count when checking and are removed together with the record.
 *
 * Invariant: `entries` is updated at once, before Settings has saved, so two
 * quick changes (or an undo after a second delete) never work on an old copy.
 */
import { useCallback, useRef } from 'react';
import { useSettings, type Settings } from '../context/SettingsContext';
import { knownIds, type MergeableRecord } from '../utils/recordIds';

type IgnoreKey = 'ignoredModels' | 'ignoredMcpServers' | 'ignoredSkills';
type IgnorableRecord = MergeableRecord & { url?: string | null };
type SettingsAccess = { settings: Settings; saveSettings: (settings: Partial<Settings>) => void };

export function useIgnoreList(key: IgnoreKey, access?: SettingsAccess) {
    const context = useSettings();
    const { settings, saveSettings } = access ?? context;
    const stored = settings[key];

    const lastStored = useRef(stored);
    const entries = useRef<string[]>(stored ?? []);
    if (lastStored.current !== stored) {
        lastStored.current = stored;
        entries.current = stored ?? [];
    }
    const save = useRef(saveSettings);
    save.current = saveSettings;

    const update = useCallback((next: string[]) => {
        if (next.length === entries.current.length && next.every((entry, i) => entry === entries.current[i])) return;
        entries.current = next;
        save.current({ [key]: next });
    }, [key]);

    /** Remember deleted records, with every id that was merged into them. */
    const ignore = useCallback((records: IgnorableRecord[]) => {
        update(Array.from(new Set([...entries.current, ...records.flatMap(knownIds)])));
    }, [update]);

    /** The user wants these records again. */
    const restore = useCallback((records: IgnorableRecord[]) => {
        const wanted = new Set(records.flatMap(record => [...knownIds(record), ...(record.url ? [record.url] : [])]).map(id => id.toLowerCase()));
        update(entries.current.filter(entry => !wanted.has(entry.toLowerCase())));
    }, [update]);

    /** Drops the records on the list. Ids are compared without case. */
    const withoutIgnored = useCallback(<T extends IgnorableRecord>(records: T[]): T[] => {
        if (entries.current.length === 0) return records;
        const ignored = new Set(entries.current.map(entry => entry.toLowerCase()));
        return records.filter(record => !ignored.has(record.id.toLowerCase()) && !(record.url && ignored.has(record.url.toLowerCase())));
    }, []);

    return { ignore, restore, withoutIgnored };
}
