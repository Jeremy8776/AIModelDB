/**
 * API Service Module
 * 
 * Main barrel export for the refactored API service.
 * This module provides a clean public API for all model fetching,
 * translation, and provider interaction functionality.
 * 
 * Organized by category:
 * - Configuration and Constants
 * - Provider API Calls
 * - Data Source Fetchers
 * - Translation
 * - Filtering and Validation
 * - Utilities
 */

// ============================================================================
// Configuration and Constants
// ============================================================================
export { DEFAULT_API_DIR, MODEL_OPTIONS } from './config';

// ============================================================================
// Provider API Calls
// ============================================================================
export {
    getEffectiveApiKey,
    callProvider,
    callProviderText,
    callProviderLLM
} from './providers';

// ============================================================================
// Data Source Fetchers
// ============================================================================

// Core platform fetchers
export {
    huggingFaceFetcher,
    fetchPopularGenerativeRepos,
    fetchArtificialAnalysisIndex
} from './fetchers';


// Image generation platform fetchers
export {
    fetchCivitai
} from './fetchers';

// Registry fetchers
export {
    openModelDBFetcher,
    ollamaLibraryFetcher
} from './fetchers';

// Hosted provider model catalogs
export {
    openRouterFetcher,
    modelsDevFetcher,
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
    nvidiaFetcher,
    openAICompatProviderFetchers,
    openAIFetcher,
    groqFetcher,
    xaiFetcher,
    cerebrasFetcher,
    perplexityFetcher,
    togetherFetcher,
    fireworksFetcher,
    deepinfraFetcher,
} from './fetchers';

// ============================================================================
// Translation
// ============================================================================
export {
    translateChineseModels,
    containsChinese,
    containsOtherAsianLanguages
} from './translation';

// ============================================================================
// Filtering and Validation
// ============================================================================
export {
    applyCorporateFiltering,
    applyCorporateFilteringAsync,
    isModelComplete
} from './filtering';

// ============================================================================
// Utilities
// ============================================================================
export {
    normalizeDate,
    normalizeLicenseName,
    determineType,
    determineCommercialUse,
    inferLicenseFromTags,
    determineDomain,
    determineDomainFromTopics,
    inferParametersFromNameTags,
    mapSpdxToType,
    safeFetch
} from './utils';

// ============================================================================
// Validation Schemas (Zod)
// ============================================================================
export {
    ModelSchema,
    LicenseSchema,
    HostingSchema,
    PricingSchema,
    DomainSchema,
    HuggingFaceModelSchema,
    OllamaModelSchema,
    OllamaResponseSchema,
    safeParse,
    validateModels,
    coerceToModel,
    type ValidatedModel
} from './schemas';
