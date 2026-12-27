/**
 * Adds leaderboard scores to models that are already known.
 *
 * Invariants:
 *  - It never adds a model. A score that matches nothing is dropped and counted in the log.
 *  - Only `benchmarks` changes. A score replaces the one of the same name and nothing else.
 *  - A model from this sync is preferred over the stored copy, which is from before the sync.
 *  - An unscored match returns no patch, so a sync without news writes nothing.
 */
import type { BenchmarkEntry, Model } from '../../types';
import { benchmarkSources, type BenchmarkSource, type ModelScores } from '../api/fetchers/benchmarks';
import { UNKNOWN_LICENSE } from '../api/utils/license-utils';
import { createModelMatcher } from './modelMatcher';
import type { SourceError, SyncCallbacks, SyncOptions } from './SyncTypes';

export interface BenchmarkResult {
    /** Known models with their new scores. */
    models: Model[];
    errors: SourceError[];
}

export const enabledBenchmarkSources = (options: Pick<SyncOptions, 'dataSources'>): BenchmarkSource[] =>
    benchmarkSources.filter(source => options.dataSources?.[source.id] === true);

/** A stand-in record, so that a score is matched by the same rules as any other model. */
function probe({ name, provider, domain, hubId }: ModelScores): Model {
    const url = hubId ? `https://huggingface.co/${hubId}` : null;
    return {
        id: hubId ?? `leaderboard:${name}`, name, provider, domain, source: hubId ? 'HuggingFace' : 'Leaderboard', url, repo: url,
        license: UNKNOWN_LICENSE,
        hosting: { weights_available: false, api_available: false, on_premise_friendly: false },
    };
}

function withScores(model: Model, scores: BenchmarkEntry[]): Model | null {
    const byName = new Map((model.benchmarks || []).map(entry => [entry.name, entry]));
    const news = scores.filter(entry => byName.get(entry.name)?.score !== entry.score);
    if (news.length === 0 || model.editedFields?.includes('benchmarks')) return null;
    news.forEach(entry => byName.set(entry.name, entry));
    return { ...model, benchmarks: Array.from(byName.values()) };
}

/** Matches scores to `models` (from this sync) first, then to `stored`. Pure. */
export function applyScores(scores: ModelScores[], models: Model[], stored: Model[]): { changed: Model[]; matched: number } {
    // With a repository id only the exact rules count: a fine-tune often has its base model's name.
    const matchers = [models, stored].map(list => ({ byName: createModelMatcher(list), exact: createModelMatcher(list, { matchByName: false }) }));
    const changed = new Map<string, Model>();
    let matched = 0;
    for (const score of scores) {
        const wanted = probe(score);
        const known = matchers.map(m => (score.hubId ? m.exact : m.byName)(wanted)).find(Boolean);
        if (!known) continue;
        matched++;
        const next = withScores(changed.get(known.id) ?? known, score.benchmarks);
        if (next) changed.set(known.id, next);
    }
    return { changed: Array.from(changed.values()), matched };
}

export async function runBenchmarks(models: Model[], options: SyncOptions, callbacks: SyncCallbacks = {}): Promise<BenchmarkResult> {
    const stored = options.knownModels ?? [];
    const sources = enabledBenchmarkSources(options);
    const errors: SourceError[] = [];
    const scores: ModelScores[] = [];
    if (sources.length === 0 || (models.length === 0 && stored.length === 0)) return { models: [], errors };

    await Promise.all(sources.map(async source => {
        callbacks.onLog?.(`Fetching from ${source.name}...`);
        try {
            const found = await source.fetch({ gitHubToken: options.gitHubToken, abortSignal: callbacks.abortSignal });
            scores.push(...found.scores);
            const { matched } = applyScores(found.scores, models, stored);
            callbacks.onLog?.(`${source.name}: ${matched} of ${found.scores.length} scored models are in the database`);
            found.warnings.forEach(message => errors.push({ source: source.name, message }));
        } catch (error) {
            if (callbacks.abortSignal?.aborted) return;
            const message = error instanceof Error ? error.message : String(error);
            callbacks.onLog?.(`${source.name}: Failed - ${message}`);
            errors.push({ source: source.name, message });
        }
    }));
    return { models: applyScores(scores, models, stored).changed, errors };
}
