/**
 * Fetchers Module
 * 
 * This module exports all data source fetchers organized by platform type.
 * Each fetcher retrieves model data from external sources and returns
 * complete and flagged models.
 */

// Core platform fetchers
export * from './huggingface';
export { fetchPopularGenerativeRepos } from './github';
export { fetchArtificialAnalysisIndex } from './artificial-analysis';

// Image generation platform fetchers
export { fetchCivitai, isInventedCivitaiModel } from './image-platforms';

// Registry fetchers
export * from './registries/openmodeldb';
export { ollamaLibraryFetcher } from './registries/ollama-library';
export { onnxModelZooFetcher, mapOnnxManifest } from './registries/onnx-model-zoo';
export { kaggleFetcher, tensorFlowHubFetcher } from './registries/kaggle';
export { qualcommAiHubFetcher, appleCoreMlFetcher } from './registries/hub-orgs';
export { torchHubFetcher } from './registries/torch-hub';

// Hosted provider model catalogs
export { modelsDevFetcher } from './providers/models-dev';
export { openRouterFetcher, fetchOpenRouterModels, mapOpenRouterModel } from './providers/openrouter';
export { anthropicFetcher, fetchAnthropicModels, mapAnthropicModel } from './providers/anthropic';
export { mistralFetcher, fetchMistralModels, mapMistralModel } from './providers/mistral';
export { geminiFetcher, fetchGeminiModels, mapGeminiModel } from './providers/gemini';
export { replicateFetcher } from './providers/replicate';
export { azureFetcher } from './providers/azure';
export { bedrockFetcher } from './providers/bedrock';
export { cohereFetcher, fetchCohereModels, mapCohereModel } from './providers/cohere';
export {
    openAICompatProviderFetchers,
    openAIFetcher,
    groqFetcher,
    xaiFetcher,
    cerebrasFetcher,
    perplexityFetcher,
    togetherFetcher,
    fireworksFetcher,
    deepinfraFetcher,
    nvidiaFetcher,
} from './providers/openai-compat-providers';
