/** Up to six models side by side in one table. What it shows is worked out in utils/compareModels. */
import { Fragment, useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';
import { Model } from '../types';
import { compareModels, compareToMarkdown, shortName } from '../utils/compareModels';
import { Modal } from './UI';

const COPIED_MS = 2000;

export function ModelComparison({ models, onClose }: { models: Model[]; onClose: () => void }) {
    const { t } = useTranslation();
    const { settings } = useSettings();
    const { currency, memoryGb } = settings;
    const groups = useMemo(() => compareModels(models, { t, currency, memoryGb }), [models, t, currency, memoryGb]);
    const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
    const best = t('comparison.best', { defaultValue: 'Best' });

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(compareToMarkdown(models, groups));
            setCopyState('copied');
        } catch {
            setCopyState('failed');
        }
        setTimeout(() => setCopyState('idle'), COPIED_MS);
    };
    const copyLabel = {
        idle: t('comparison.copyMarkdown', { defaultValue: 'Copy as Markdown' }),
        copied: t('common.copied', { defaultValue: 'Copied' }),
        failed: t('comparison.copyFailed', { defaultValue: 'Could not copy' }),
    }[copyState];

    return (
        <Modal open={true} onClose={onClose} title={t('comparison.title')} size="7xl" className="max-h-[90vh]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-text-secondary">
                    {t('comparison.hint', { defaultValue: 'A tick marks the best value in a row. A dash means that no source gives a value.' })}
                </p>
                <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-lg border border-border bg-bg-input px-3 py-1.5 text-sm text-text hover:border-accent">
                    {copyState === 'copied' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                    <span role="status">{copyLabel}</span>
                </button>
            </div>
            <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full border-collapse text-sm text-text">
                    <thead>
                        <tr className="border-b border-border bg-bg-input">
                            <th scope="col" className="w-48 p-3"><span className="sr-only">{t('comparison.specification')}</span></th>
                            {models.map(model => (
                                <th key={model.id} scope="col" dir="auto" className="min-w-[9rem] break-words p-3 text-start align-bottom font-semibold">{shortName(model)}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {groups.map(group => (
                            <Fragment key={group.id}>
                                <tr className="border-b border-border">
                                    <th scope="colgroup" colSpan={models.length + 1} className="px-3 pb-1 pt-4 text-start text-xs font-semibold text-text-secondary">{group.label}</th>
                                </tr>
                                {group.rows.map(row => (
                                    <tr key={row.id} className="border-b border-border/50 last:border-b-0">
                                        <th scope="row" className="p-3 text-start align-top font-normal text-text-secondary">{row.label}</th>
                                        {row.cells.map((cell, i) => (
                                            <td key={models[i].id} className={`p-3 align-top tabular-nums ${cell.isBest ? 'font-semibold' : ''}`}>
                                                {cell.text}
                                                {cell.isBest && <Check size={14} role="img" aria-label={best} className="ms-1 inline text-green-500" />}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </Fragment>
                        ))}
                    </tbody>
                </table>
            </div>
        </Modal>
    );
}
