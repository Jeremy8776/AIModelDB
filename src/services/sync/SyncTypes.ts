import { Model, ApiDir } from "../../types";

/**
 * Configuration options for synchronization operations
 */
export interface SyncOptions {
    dataSources: {
        [key: string]: boolean | undefined;
        huggingface?: boolean;
        artificialanalysis?: boolean;
        civitai?: boolean;
        openmodeldb?: boolean;
        ollamaLibrary?: boolean;
        localDiscovery?: boolean;
    };
    artificialAnalysisApiKey?: string;
    replicateApiKey?: string;
    bedrockApiKey?: string;
    gitHubToken?: string;
    enableNSFWFiltering?: boolean;
    logNSFWAttempts?: boolean;
    customNSFWKeywords?: string[];
    apiConfig?: ApiDir;
    preferredModelProvider?: string | null;
    systemPrompt?: string;
    ignoredModels?: string[];
    /** The database as it was when the sync started. Tells new models from stored ones, and holds the user's NSFW decisions. */
    knownModels?: Model[];
    /** Send new models to a paid LLM for an NSFW check. Off unless the user opted in. */
    aiSafetyCheck?: boolean;
    /** Ask a paid LLM to suggest new models. Off unless the user opted in. */
    aiDiscoveryEnabled?: boolean;
    /** Send Chinese, Japanese and Korean texts to Google Translate. Off: they stay as they are. */
    translateWithGoogle?: boolean;
    /** Ignore saved sync cursors and pull everything (the "incremental sync" setting turned off). */
    fullRefresh?: boolean;
}

/**
 * Progress information for sync operations
 */
export interface SyncProgress {
    /** Current number of sources completed */
    current: number;
    /** Total number of sources to sync */
    total: number;
    /** Name of the current source being synced */
    source?: string;
    /** Number of models found from current source */
    found?: number;
    /** Live status message from console */
    statusMessage?: string;
    /** Estimated time remaining */
    eta?: string;
}

/** A source that failed, or that reported a partial problem. */
export interface SourceError {
    /** Display name of the source */
    source: string;
    message: string;
    /** Settings key of a source that refuses this region (HTTP 451). A retry cannot help, so the banner offers to turn it off. */
    blockedSourceId?: string;
}

/**
 * Result of a sync operation
 */
export interface SyncResult {
    /** Successfully synced models */
    complete: Model[];
    /** Models that were flagged during sync (e.g., NSFW content) */
    flagged: Model[];
    duplicates?: number;
    /** Partial problems from one fetcher that still returned data. A total failure must throw. */
    warnings?: string[];
    /**
     * Slow extra facts about the records in `complete`, read while the sync goes on with the scores.
     * It gives the same records again, now with those facts.
     */
    details?: () => Promise<SyncResult>;
    /** Filled by the orchestrator: every source that failed or reported a warning. */
    sourceErrors?: SourceError[];
    /** The user cancelled. The result holds what the finished sources delivered. */
    cancelled?: boolean;
}

/**
 * Callback functions for sync operation events
 */
export interface SyncCallbacks {
    /** Called when sync progress updates */
    onProgress?: (progress: SyncProgress) => void;
    /** Called when a log message is generated */
    onLog?: (message: string) => void;
    /** Called when new models are available for progressive display */
    onModelsUpdate?: (models: Model[]) => void;
    /** Called when models already passed to onModelsUpdate turn out to be blocked (AI safety check) */
    onModelsBlocked?: (models: Model[]) => void;
    /** Signal to skip long operations (legacy) */
    skipSignal?: { current: boolean };
    /** AbortSignal for cancelling the entire sync operation */
    abortSignal?: AbortSignal;
    /** Called to confirm if user wants to run LLM NSFW check (returns true to proceed, false to skip) */
    onConfirmLLMCheck?: (modelCount: number, estimatedTimeMs: number) => Promise<boolean>;
}

/**
 * Standard interface for a model data source fetcher
 */
export interface Fetcher {
    /** Unique identifier for the source (e.g., 'huggingface') */
    id: string;
    /** Display name for the source */
    name: string;
    /** Check if this source is enabled in the current options */
    isEnabled: (options: SyncOptions) => boolean;
    /** Execute the fetch operation */
    fetch: (options: SyncOptions, callbacks?: SyncCallbacks) => Promise<SyncResult>;
}
