/**
 * Runs one Models sync: fetch every enabled source, then leaderboard scores, discovery,
 * dedupe, the optional AI safety check and translation.
 *
 * Invariants:
 *  - Every record passes the source gate (ignored ids, keyword safety check)
 *    before `onModelsUpdate`, because that callback stores what it is given.
 *  - A failing source does not stop the others; it ends up in `sourceErrors`.
 *  - A source can give its records first and slow facts about them later (`details`). Scores do not
 *    wait for those, but everything after the scores does.
 *  - Cancelling is not an error. The sync stops waiting at once and returns what
 *    the finished sources delivered, with `cancelled: true`. Results and messages
 *    that arrive after that are dropped.
 */
import { Model } from "../../types";
import { SyncOptions, SyncCallbacks, SyncResult, SourceError, Fetcher } from "./SyncTypes";
import { createModelSources } from "./modelSources";
import { toSourceError } from "./sourceError";
import { createSourceGate } from "./sourceGate";
import { createModelMatcher } from "./modelMatcher";
import { runBenchmarks } from "./BenchmarkService";
import { runHubLookup } from "./HubLookupService";
import { runLLMDiscovery } from "./DiscoveryService";
import { runTranslation } from "./TranslationService";
import { runAiSafetyCheck } from "./SafetyService";
import { raceAbort } from "./syncSession";
import { performMergeBatch } from "../../utils/mergeLogic";
import { stampPrices } from "../../utils/priceSource";

export async function orchestrateSync(
    options: SyncOptions,
    callbacks: SyncCallbacks = {}
): Promise<SyncResult> {
    const { abortSignal } = callbacks;
    const isAborted = () => abortSignal?.aborted === true;

    // A cancelled source can keep running in the background; it must not report any more.
    const live: SyncCallbacks = {
        ...callbacks,
        onProgress: progress => { if (!isAborted()) callbacks.onProgress?.(progress); },
        onLog: message => { if (!isAborted()) callbacks.onLog?.(message); },
    };
    const log = (message: string) => live.onLog?.(message);

    const passGate = createSourceGate(options);
    const collected: Model[] = [];
    const flagged: Model[] = [];
    const sourceErrors: SourceError[] = [];
    const laterDetails: Promise<Model[]>[] = [];
    let ignored = 0;

    let completedSources = 0;
    const activeSources = new Set<string>();
    const fetchers = createModelSources().filter(fetcher => fetcher.isEnabled(options));

    const reportProgress = (name?: string, found?: number) => live.onProgress?.({
        current: completedSources,
        total: fetchers.length,
        source: activeSources.size > 0 ? [...activeSources].join(', ') : (name || 'Completed'),
        found,
    });

    /** Reads a source's slow facts. Never rejects: the records are already in, so a failure is only reported. */
    const readDetails = async (fetcher: Fetcher, details: () => Promise<SyncResult>): Promise<Model[]> => {
        try {
            const raw = await raceAbort(details(), abortSignal);
            (raw.warnings ?? []).forEach(message => sourceErrors.push({ source: fetcher.name, message }));
            const detailed = passGate(raw).complete.map(model => stampPrices(model));
            // Stored at once: the source has moved its cursor, so a cancel during the scores must not lose them.
            if (detailed.length > 0) callbacks.onModelsUpdate?.(detailed);
            return detailed;
        } catch (error) {
            if (!isAborted()) sourceErrors.push(toSourceError(fetcher, error));
            return [];
        }
    };

    const runFetcher = async (fetcher: Fetcher): Promise<void> => {
        const { name } = fetcher;
        activeSources.add(name);
        log(`Fetching from ${name}...`);
        reportProgress();
        let found = 0;
        try {
            const raw = await raceAbort(fetcher.fetch(options, live), abortSignal);
            const passed = passGate(raw ?? { complete: [], flagged: [] });
            const priced = passed.complete.map(model => stampPrices(model));
            found = priced.length;
            ignored += passed.ignored;
            collected.push(...priced);
            flagged.push(...passed.flagged);
            (raw?.warnings ?? []).forEach(message => {
                log(`${name}: ${message}`);
                sourceErrors.push({ source: name, message });
            });
            if (raw?.details) laterDetails.push(readDetails(fetcher, raw.details));
            if (found > 0) {
                log(`${name}: Found ${found} models`);
                callbacks.onModelsUpdate?.(priced);
            }
        } catch (error) {
            if (isAborted()) return;
            const entry = toSourceError(fetcher, error);
            console.error(`Error fetching from ${name}:`, error);
            log(`${name}: Failed - ${entry.message}`);
            sourceErrors.push(entry);
        } finally {
            activeSources.delete(name);
            completedSources++;
            reportProgress(name, found);
        }
    };

    /** The result so far. `flagged` can hold the same model from two sources. */
    const finish = (complete: Model[], duplicates: number): SyncResult => ({
        complete,
        flagged: [...new Map(flagged.map(model => [model.id, model] as const)).values()],
        duplicates,
        sourceErrors,
        cancelled: isAborted(),
    });

    let complete: Model[] = [];
    let duplicates = 0;
    try {
        live.onProgress?.({ current: 0, total: fetchers.length });
        await Promise.all(fetchers.map(runFetcher));

        complete = performMergeBatch([], collected, true).models;
        duplicates = collected.length - complete.length;
        if (isAborted()) return finish(complete, duplicates);

        const applyChanges = (changed: Model[]) => {
            if (changed.length === 0) return;
            const byId = new Map(changed.map(model => [model.id, model]));
            complete = complete.map(model => byId.get(model.id) ?? model);
            callbacks.onModelsUpdate?.(changed);
        };
        applyChanges(await raceAbort(runHubLookup(complete, options, live), abortSignal));

        // Scores need the models first, so leaderboards run after the other sources.
        const scored = await raceAbort(runBenchmarks(complete, options, live), abortSignal);
        sourceErrors.push(...scored.errors);
        applyChanges(scored.models);

        for (const detailed of await Promise.all(laterDetails)) {
            complete = performMergeBatch(complete, detailed, true).models;
        }

        const discovery = await runLLMDiscovery(options, live);
        sourceErrors.push(...discovery.errors);
        const discovered = passGate({ complete: discovery.models, flagged: [] });
        flagged.push(...discovered.flagged);
        ignored += discovered.ignored;
        const fresh = withoutKnownSuggestions(discovered.complete, [...(options.knownModels ?? []), ...complete]);
        const beforeDiscovery = complete.length + fresh.length;
        complete = performMergeBatch(complete, fresh, true).models;
        duplicates += beforeDiscovery - complete.length;

        if (ignored > 0) log(`[Sync] Filtered out ${ignored} ignored models (previously deleted).`);
        if (flagged.length > 0) log(`Safety filter: ${flagged.length} models held back for review`);
        log(`[Sync] ${complete.length} unique models from all sources, ${duplicates} duplicates merged.`);

        const safety = await runAiSafetyCheck(complete, options, live);
        complete = safety.complete;
        flagged.push(...safety.flagged);
        safety.warnings.forEach(message => sourceErrors.push({ source: 'AI safety check', message }));
        // The sources' results were merged as they came in, so these have to be taken back.
        if (safety.flagged.length > 0) callbacks.onModelsBlocked?.(safety.flagged);
        if (isAborted()) return finish(complete, duplicates);

        complete = await raceAbort(
            runTranslation(complete, options, live, completedSources, fetchers.length),
            abortSignal
        );
        live.onProgress?.({ current: fetchers.length, total: fetchers.length, source: 'Completed' });
        return finish(complete, duplicates);
    } catch (error) {
        if (isAborted()) return finish(complete, duplicates);
        console.error("Error syncing models:", error);
        log(`Error syncing models: ${error instanceof Error ? error.message : String(error)}`);
        throw error;
    }
}

/** An AI suggestion may add a model, but must never change what a real source already said about one. */
function withoutKnownSuggestions(discovered: Model[], known: Model[]): Model[] {
    if (!discovered.some(model => model.source === 'AI Discovery')) return discovered;
    const isKnown = createModelMatcher(known);
    return discovered.filter(model => model.source !== 'AI Discovery' || !isKnown(model));
}
