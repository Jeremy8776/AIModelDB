/**
 * The list of model sources a sync can run, in registration order.
 * Older fetchers are plain functions, so they get a small adapter here.
 */
import { Fetcher, SyncCallbacks } from "./SyncTypes";
import { FetcherRegistry } from "./FetcherRegistry";
import {
    huggingFaceFetcher,
    openModelDBFetcher,
    ollamaLibraryFetcher,
    fetchArtificialAnalysisIndex,
    fetchCivitai,
    fetchCivitasBay,
    fetchPopularGenerativeRepos,
    openRouterFetcher,
    anthropicFetcher,
    mistralFetcher,
    geminiFetcher,
    cohereFetcher,
    onnxModelZooFetcher,
    kaggleFetcher,
    tensorFlowHubFetcher,
    qualcommAiHubFetcher,
    appleCoreMlFetcher,
    torchHubFetcher,
    replicateFetcher,
    azureFetcher,
    bedrockFetcher,
    openAICompatProviderFetchers,
} from "../api";

/** `reportStatus` shows a source's own progress text next to the overall progress. */
export function createModelSources(reportStatus: (source: string, message: string) => void): Fetcher[] {
    const registry = new FetcherRegistry();

    registry.register(huggingFaceFetcher);
    registry.register(openModelDBFetcher);
    registry.register(ollamaLibraryFetcher);
    registry.register(openRouterFetcher);
    registry.register(anthropicFetcher);
    registry.register(mistralFetcher);
    registry.register(geminiFetcher);
    registry.register(cohereFetcher);
    registry.register(onnxModelZooFetcher);
    registry.register(kaggleFetcher);
    registry.register(tensorFlowHubFetcher);
    registry.register(qualcommAiHubFetcher);
    registry.register(appleCoreMlFetcher);
    registry.register(torchHubFetcher);
    registry.register(replicateFetcher);
    registry.register(azureFetcher);
    registry.register(bedrockFetcher);
    openAICompatProviderFetchers.forEach(fetcher => registry.register(fetcher));

    registry.register({
        id: 'artificialAnalysis',
        name: 'Artificial Analysis',
        isEnabled: (opts) => opts.dataSources?.artificialanalysis === true,
        fetch: async (opts, callbacks) => fetchArtificialAnalysisIndex(opts.artificialAnalysisApiKey, callbacks?.abortSignal)
    });

    registry.register({
        id: 'civitai',
        name: 'Civitai',
        isEnabled: (opts) => opts.dataSources?.civitai === true,
        fetch: async (_opts, callbacks) => fetchCivitai(callbacks?.abortSignal)
    });

    // Popular generative-AI repos. The token is optional; unauthenticated calls
    // work but hit the 60 an hour limit fast.
    registry.register({
        id: 'github',
        name: 'GitHub',
        isEnabled: (opts) => opts.dataSources?.github === true,
        fetch: async (opts, callbacks) => fetchPopularGenerativeRepos(30, opts.gitHubToken, callbacks?.abortSignal)
    });

    registry.register({
        id: 'civitasBay',
        name: 'CivitasBay',
        isEnabled: (opts) => opts.dataSources?.civitasbay === true,
        fetch: async (opts, callbacks?: SyncCallbacks) => fetchCivitasBay(
            opts.apiConfig,
            (message) => {
                callbacks?.onLog?.(message);
                reportStatus('CivitasBay', message);
            },
            callbacks?.onConfirmLLMCheck,
            { fullRefresh: opts.fullRefresh, abortSignal: callbacks?.abortSignal }
        )
    });

    return registry.getAll();
}
