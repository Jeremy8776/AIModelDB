/**
 * Toast Container Component
 * 
 * Container for all toast notifications in the application.
 * Manages display of import and validation completion toasts.
 * 
 * @module ToastContainer
 */

import { ImportToastData } from '../../hooks/useModalState';
import { ImportToast } from './ImportToast';
import { ValidationToast, ValidationToastData } from './ValidationToast';

/**
 * Props for the ToastContainer component
 */
export interface ToastContainerProps {
    importToast: ImportToastData | null;
    failedSources?: number;
    onDismissImport: () => void;
    validationToast: ValidationToastData | null;
    onDismissValidation: () => void;
    onViewDetailsValidation?: () => void;
    theme: 'light' | 'dark';
}

/**
 * Toast container component for displaying notifications.
 * 
 * Renders active toast notifications including:
 * - Import completion toast (top center)
 * - Validation completion toast (bottom right)
 * 
 * @param props - ToastContainer component props
 * @returns JSX.Element
 */
export function ToastContainer({
    importToast,
    failedSources,
    onDismissImport,
    validationToast,
    onDismissValidation,
    onViewDetailsValidation,
    theme
}: ToastContainerProps) {
    return (
        <>
            {/* Import Toast */}
            {importToast && (
                <ImportToast importToast={importToast} failedSources={failedSources} onDismiss={onDismissImport} theme={theme} />
            )}

            {/* Validation Toast */}
            {validationToast && (
                <ValidationToast
                    validationToast={validationToast}
                    onDismiss={onDismissValidation}
                    onViewDetails={onViewDetailsValidation}
                    theme={theme}
                />
            )}
        </>
    );
}
