/**
 * Reads the real licence of marketplace plugins.
 *
 * The marketplace manifests do not state one, so it comes from the LICENSE file in the plugin's
 * own folder, or at the root of the plugin author's repository. A plugin that lives inside the
 * marketplace repository only counts its own file: those folders come from many authors, and the
 * root licence does not say it covers them. No file, or a text this app cannot name for certain,
 * leaves the licence unknown.
 */

import type { LicenseInfo, Skill } from '../../../../types';
import { identifyLicenseText, licenseInfoFrom, UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceText, isAbortError, SourceHttpError } from '../../utils/source-http';

const CACHE_KEY = 'aiModelDB_pluginLicenses';
const CACHE_DAYS = 30;
const FILE_NAMES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'];
const CONCURRENCY = 6;
/** shortcut: 300 requests per sync, the rest follow in later syncs from the cache. Raise it if the lists grow far past 450 plugins. */
const REQUEST_BUDGET = 300;

/** `id` is null when the file is missing or not recognised. */
interface CacheEntry { id: string | null; url?: string; at: number }
type Cache = Record<string, CacheEntry>;

function readCache(): Cache {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Cache : {};
    } catch {
        return {};
    }
}

function writeCache(cache: Cache): void {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* only a cache */ }
}

const isFresh = (entry: CacheEntry | undefined, now: number): entry is CacheEntry =>
    !!entry && typeof entry.at === 'number' && now - entry.at < CACHE_DAYS * 86_400_000;

const infoOf = (entry: CacheEntry): LicenseInfo => (entry.id ? licenseInfoFrom(entry.id, entry.url) : UNKNOWN_LICENSE);

/** Fills in the licence of each plugin. `marketplace` is the "owner/repo" that holds the list. */
export async function withPluginLicenses(skills: Skill[], marketplace: string, signal?: AbortSignal): Promise<Skill[]> {
    const now = Date.now();
    const cache = readCache();
    let budget = REQUEST_BUDGET;
    let stopped = false;

    const keyOf = (skill: Skill): string | null => {
        const repo = skill.source_repo;
        if (!repo?.owner || !repo.repo) return null;
        // Plain names only, so a value from the manifest cannot point the request elsewhere.
        const parts = [repo.owner, repo.repo, ...(repo.path || '').split('/').filter(part => part && part !== '.')];
        return parts.every(part => /^[\w.@ -]+$/.test(part) && part !== '..') ? parts.join('/') : null;
    };

    const lookUp = async (key: string): Promise<void> => {
        const [owner, repo, ...path] = key.split('/');
        const inMarketplace = `${owner}/${repo}`.toLowerCase() === marketplace.toLowerCase();
        const folders = path.length ? [path.join('/'), ...(inMarketplace ? [] : [''])] : inMarketplace ? [] : [''];
        for (const folder of folders) {
            for (const file of FILE_NAMES) {
                if (stopped || budget-- <= 0) return;
                const filePath = [owner, repo, 'HEAD', ...folder.split('/').filter(Boolean), file].map(encodeURIComponent).join('/');
                try {
                    const text = await fetchSourceText(`https://raw.githubusercontent.com/${filePath}`, { signal });
                    const url = `https://github.com/${filePath.replace('/HEAD/', '/blob/HEAD/')}`;
                    cache[key] = { id: identifyLicenseText(text), url, at: now };
                    return;
                } catch (err) {
                    if (isAbortError(err)) throw err;
                    const status = err instanceof SourceHttpError ? err.status : undefined;
                    if (status === 404) continue;
                    if (status === 429 || status === 403) stopped = true;
                    return; // not an answer: ask again next sync
                }
            }
        }
        cache[key] = { id: null, at: now };
    };

    const queue = Array.from(new Set(skills.map(keyOf))).filter((key): key is string => key !== null && !isFresh(cache[key], now));
    const worker = async () => {
        for (let key = queue.shift(); key !== undefined && !stopped && budget > 0; key = queue.shift()) await lookUp(key);
    };
    try {
        await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    } finally {
        writeCache(cache);
    }

    return skills.map(skill => {
        const key = keyOf(skill);
        const entry = key ? cache[key] : undefined;
        return entry ? { ...skill, license: infoOf(entry) } : skill;
    });
}
