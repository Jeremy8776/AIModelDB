/**
 * Event for tracking specific metadata changes during validation
 */
export interface ValidationUpdateEvent {
    modelId: string;
    modelName: string;
    field: string;
    oldValue: unknown;
    newValue: unknown;
}

/**
 * Summary of results for a validation operation
 */
export interface ValidationSummary {
    /** Records the run set out to check. */
    totalModels: number;
    /** Records that had at least one blank field filled. */
    modelsUpdated: number;
    fieldsUpdated: {
        description: number;
        parameters: number;
        context_window: number;
        license: number;
        release_date: number;
        tags: number;
        pricing: number;
        other: number;
    };
    updates: ValidationUpdateEvent[];
    /** Records that got no usable answer. They are unchanged. */
    errors: number;
    /** Why, for the last failure. */
    errorMessage?: string;
    /** Stopped by the user. Records filled before that are kept. */
    cancelled?: boolean;
    webSearchUsed: boolean;
}
