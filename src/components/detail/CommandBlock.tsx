import React from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface CommandBlockProps {
    label: string;
    text: string;
    /** What the button copies, for example "Copy config". */
    copyLabel: string;
}

/** Text to paste elsewhere (a command, an address or a config), with a copy button. */
export function CommandBlock({ label, text, copyLabel }: CommandBlockProps) {
    const { t } = useTranslation();
    const [copied, setCopied] = React.useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            // The clipboard can be refused. The text can still be selected and copied by hand.
        }
    };
    return (
        <div className="rounded-lg border border-border bg-bg overflow-hidden">
            <div className="flex items-center justify-between px-2.5 py-1 text-[10px] text-text-secondary border-b border-border">
                <span className="truncate" title={label}>{label}</span>
                <button
                    type="button"
                    onClick={copy}
                    className="ms-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-bg-input shrink-0"
                >
                    {copied ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                    {copied ? t('common.copied', { defaultValue: 'Copied' }) : copyLabel}
                </button>
            </div>
            <div className="flex items-start gap-1.5 px-2.5 py-2 text-xs">
                <Terminal size={12} className="mt-0.5 text-text-secondary shrink-0" />
                <pre dir="ltr" className="min-w-0 whitespace-pre-wrap break-all font-mono text-text">{text}</pre>
            </div>
        </div>
    );
}
