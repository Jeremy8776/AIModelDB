/**
 * Validation State Hook
 *
 * Holds the notification shown when a validation run ends.
 *
 * @module useValidationState
 */

import { useState } from 'react';
import { ValidationSummary } from '../types/validation';

export interface ValidationToastState {
    completed: number;
    failed: number;
    summary?: ValidationSummary;
}

export interface ValidationState {
    validationToast: ValidationToastState | null;
    setValidationToast: (toast: ValidationToastState | null) => void;
}

export function useValidationState(): ValidationState {
    const [validationToast, setValidationToast] = useState<ValidationToastState | null>(null);
    return { validationToast, setValidationToast };
}
