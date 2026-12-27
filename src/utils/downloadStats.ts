/**
 * Download counts of a record that several sources report on.
 *
 * `source_stats` holds each source's own latest count and `downloads` is their
 * sum. A source only ever replaces its own entry, so a repeated sync cannot
 * inflate the total.
 */
import { Model } from '../types';
import { primarySource, realSources } from './agentSource';

type SourceStats = NonNullable<Model['source_stats']>;
type StatEntry = SourceStats[string];

const hasStats = (stats: Model['source_stats']): stats is SourceStats => !!stats && Object.keys(stats).length > 0;

/** True when `incoming` carries a date that is before the one already stored. */
const isOlder = (incoming: StatEntry, stored: StatEntry | undefined): boolean =>
    !!stored?.updated_at && !!incoming.updated_at && Date.parse(incoming.updated_at) < Date.parse(stored.updated_at);

const totalOf = (stats: SourceStats): number | null => {
    const known = Object.values(stats).map(s => s.downloads).filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
    return known.length > 0 ? known.reduce((sum, n) => sum + n, 0) : null;
};

/** The per-source counts and the total after merging `incoming` into `existing`. */
export function mergeDownloads(existing: Model, incoming: Model): Pick<Model, 'downloads' | 'source_stats'> {
    const stats: SourceStats = { ...(existing.source_stats || {}) };
    const incomingPrimary = primarySource(incoming.source);

    // A total with no breakdown is one source's own count. When the incoming source is
    // already credited, assume it is that one's: it is replaced below, not added to.
    if (!hasStats(existing.source_stats) && existing.downloads != null) {
        const owner = incoming.downloads != null && realSources(existing.source).includes(incomingPrimary)
            ? incomingPrimary
            : primarySource(existing.source);
        if (owner) stats[owner] = { downloads: existing.downloads, updated_at: existing.updated_at || undefined };
    }

    const reported: SourceStats = hasStats(incoming.source_stats)
        ? incoming.source_stats
        : incomingPrimary && incoming.downloads != null
            ? { [incomingPrimary]: { downloads: incoming.downloads, updated_at: incoming.updated_at || undefined } }
            : {};
    for (const [source, entry] of Object.entries(reported)) {
        if (!isOlder(entry, stats[source])) stats[source] = entry;
    }

    return { source_stats: stats, downloads: totalOf(stats) ?? existing.downloads ?? incoming.downloads ?? null };
}

/**
 * Sources whose fetchers never report a download count. Older versions credited
 * the merged total to the first source in the list, so an entry for one of
 * these is always that mistake and was counted twice.
 */
const SOURCES_WITHOUT_COUNTS = new Set([
    'artificialanalysis', 'artificial analysis', 'anthropic', 'cerebras', 'civitasbay', 'cohere', 'deepinfra',
    'fireworks ai', 'google gemini api', 'groq', 'mistral ai', 'nvidia nim', 'onnx model zoo', 'openai',
    'openmodeldb', 'openrouter', 'perplexity', 'together ai', 'xai',
]);

/**
 * Removes the double-counted entries from a stored record and corrects its total.
 *
 * Only acts when the right value is certain: a source that does report counts is
 * left over, and the user has not set the number by hand. An inflated entry of a
 * source that does report counts cannot be told from a real one here; the next
 * sync of that source replaces it. Safe to run on every load.
 */
export function repairInflatedDownloads(model: Model): Model {
    if (!hasStats(model.source_stats) || model.editedFields?.includes('downloads')) return model;
    const entries = Object.entries(model.source_stats);
    const real = entries.filter(([source]) => !SOURCES_WITHOUT_COUNTS.has(source.trim().toLowerCase()));
    if (real.length === entries.length) return model;
    const stats = Object.fromEntries(real);
    const total = totalOf(stats);
    return total === null ? model : { ...model, source_stats: stats, downloads: total };
}
