/** The head of the "What is new" view: the period, the hidden copies and what changed for favourites. */
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';
import type { WhatIsNew } from '../hooks/useWhatIsNew';
import type { FavouriteChange, NewSince } from '../services/recordHistory';
import type { EntityType, Pricing } from '../types';
import { fmtDate } from '../utils/format';
import { formatPrice, readPrice } from '../utils/priceFormat';
import { retirementText } from './modelFacts';
import { ThemedSelect } from './ThemedSelect';

const CHANGES_SHOWN = 8;
const DAY = 86_400_000;

interface WhatIsNewBarProps {
    view: WhatIsNew;
    entity: EntityType;
    /** Repackaged copies among the new models. */
    copies: number;
    onOpenModel: (id: string) => void;
}

export function WhatIsNewBar({ view, entity, copies, onOpenModel }: WhatIsNewBarProps) {
    const { t } = useTranslation();
    const { settings } = useSettings();
    const { history, since, setSince, showCopies, setShowCopies } = view;
    if (since === null) return null;

    const oldest = since === 'sync' ? history.lastSync ?? '' : new Date(Date.now() - (since === '7d' ? 7 : 30) * DAY).toISOString();
    const changes = history.changes.filter(change => change.at >= oldest);
    const price = (entry: Pricing) => {
        const view = readPrice(entry, settings.currency);
        return view ? formatPrice(view, settings.currency, t).amounts : '?';
    };
    const describe = (change: FavouriteChange): string => [
        change.price && t('whatIsNew.priceChange', { defaultValue: 'price was {{from}}, now {{to}}', from: price(change.price.from), to: price(change.price.to) }),
        change.retirement && (change.retirement.to
            ? `${change.retirement.to.host}: ${retirementText(change.retirement.to, t)}`
            : t('whatIsNew.retirementGone', { defaultValue: 'no longer has a retirement date' })),
    ].filter(Boolean).join('; ');
    const label = t('whatIsNew.title', { defaultValue: 'What is new' });

    return (
        <section aria-label={label} className="mb-3 rounded-xl border border-accent/40 bg-bg-card p-3 text-sm text-text">
            <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-semibold">{label}</h2>
                <div className="min-w-[10rem]">
                    <ThemedSelect
                        ariaLabel={label}
                        value={since}
                        onChange={value => setSince(value as NewSince)}
                        options={[
                            { value: 'sync', label: t('whatIsNew.lastSync', { defaultValue: 'In the last sync' }) },
                            { value: '7d', label: t('whatIsNew.days', { defaultValue: 'In the last {{days}} days', days: 7 }) },
                            { value: '30d', label: t('whatIsNew.days', { defaultValue: 'In the last {{days}} days', days: 30 }) },
                        ]}
                    />
                </div>
                {entity === 'models' && copies > 0 && (
                    <button type="button" onClick={() => setShowCopies(!showCopies)} className="text-xs text-text-secondary underline hover:text-text">
                        {showCopies
                            ? t('whatIsNew.hideCopies', { defaultValue: 'Hide {{total}} repackaged copies (GGUF, 4-bit and similar)', total: copies.toLocaleString() })
                            : t('whatIsNew.showCopies', { defaultValue: 'Show {{total}} repackaged copies (GGUF, 4-bit and similar)', total: copies.toLocaleString() })}
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => setSince(null)}
                    className="ms-auto inline-flex items-center gap-1 rounded-lg border border-border bg-bg-input px-2 py-1 text-xs hover:border-accent"
                >
                    <X className="size-3" aria-hidden="true" />
                    {t('whatIsNew.close', { defaultValue: 'Show everything' })}
                </button>
            </div>
            {entity === 'models' && changes.length > 0 && (
                <div className="mt-3">
                    <h3 className="mb-1 text-xs font-semibold text-text-secondary">{t('whatIsNew.favourites', { defaultValue: 'Changes to your favourites' })}</h3>
                    <ul className="space-y-1">
                        {changes.slice(0, CHANGES_SHOWN).map(change => (
                            <li key={`${change.id}|${change.at}`} className="text-xs">
                                <button type="button" onClick={() => onOpenModel(change.id)} className="font-medium text-accent hover:underline">{change.name}</button>
                                {': '}{describe(change)} <span className="text-text-secondary">({fmtDate(change.at)})</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}
