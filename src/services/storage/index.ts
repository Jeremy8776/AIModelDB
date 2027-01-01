/**
 * Storage Module
 * 
 * Provides a unified interface for persistent storage with IndexedDB as primary
 * and localStorage as fallback.
 */

export {
    isIndexedDBAvailable,
    saveModels,
    applyModelChanges,
    loadModels,
    deleteModel,
    clearModels,
    getModelCount,
    saveMetadata,
    loadMetadata,
    migrateFromLocalStorage,
    deleteDatabase,
    closeDatabase
} from './indexedDBStorage';
