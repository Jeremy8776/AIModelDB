/**
 * Sync Service (Facade)
 * 
 * Orchestrates the synchronization process by delegating to specific micro-services.
 * 
 * @module syncService
 */

import { SyncOptions, SyncCallbacks, SyncResult } from "./sync/SyncTypes";
import { orchestrateSync } from "./sync/SyncOrchestrator";

export type { SyncOptions, SyncCallbacks, SyncResult, SyncProgress, SourceError } from "./sync/SyncTypes";

/**
 * Synchronize all enabled data sources and return combined results.
 */
export async function syncAllSources(
    options: SyncOptions,
    callbacks?: SyncCallbacks
): Promise<SyncResult> {
    return orchestrateSync(options, callbacks);
}
