/**
 * "Report a problem" and "Copy error details", for the error screens and the sync errors.
 *
 * It uses safeText and no hooks of react-i18next, because it is part of the crash screens.
 * Nothing is sent: one button opens a form in the browser, the other fills the clipboard.
 */
import { useState } from 'react';
import { safeText } from '../i18n/safeText';
import { openProblemReport, problemDetails } from '../utils/problemReport';

interface Props {
    /** The error as the user may paste it into the form. */
    details?: string;
    className?: string;
}

const BUTTON = 'underline underline-offset-2 hover:no-underline';

export function ProblemActions({ details, className = '' }: Props) {
    const [note, setNote] = useState('');

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(await problemDetails(details!));
            setNote(safeText('common.copied', 'Copied'));
        } catch {
            setNote(safeText('errors.copyFailed', 'Could not copy'));
        }
    };

    return (
        <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-xs ${className}`}>
            <button type="button" className={BUTTON} onClick={() => { void openProblemReport(); }}
                title={safeText('errors.reportHint', 'Opens a form on GitHub with your app version and system. Nothing else is sent.')}>
                {safeText('errors.report', 'Report a problem')}
            </button>
            {details && <button type="button" className={BUTTON} onClick={copy}>{safeText('errors.copyDetails', 'Copy error details')}</button>}
            <span role="status">{note}</span>
        </div>
    );
}
