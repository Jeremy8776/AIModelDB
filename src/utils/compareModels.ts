/**
 * The rows of the comparison table. Pure, so the table and the Markdown copy show the same.
 *
 * Invariants:
 *  - A row without any value is left out. A missing value is a dash, never a "No".
 *  - "Best" is only marked where more or less is plainly better, when at least two models
 *    have a value, and not when they are all the same.
 */
import type { TFunction } from 'i18next';
import { capabilityLabel, fitLabel, retirementText } from '../components/modelFacts';
import { commercialUseOf } from '../services/api/utils/license-utils';
import type { Model } from '../types';
import { formatCurrency, type CurrencyCode } from './currency';
import { fmtDate, kfmt } from './format';
import { memoryFit, memoryNeededGb } from './memoryFit';
import { capabilitiesOf } from './modelCapabilities';
import { contextTokens, parameterCount, shortCount } from './modelNumbers';
import { formatPrice, mainApiPrice, mainSubscription, readCachePrices, readPrice } from './priceFormat';
import { formatReleaseDate } from './pricing';
import { nextRetirement } from './retirement';

export const MIN_COMPARE = 2;
export const MAX_COMPARE = 6;
const DASH = '—';

interface Cell { text: string; isBest: boolean }
export interface CompareRow { id: string; label: string; cells: Cell[] }
export interface CompareGroup { id: string; label: string; rows: CompareRow[] }

interface Options { t: TFunction; currency: CurrencyCode; memoryGb?: number | null }

type Better = 'more' | 'less';

/** A speed or a cost counts the other way round, so a score with such a unit gets no mark. */
const SCORE_UNIT = /^(%|elo|index|score|points?)?$/i;

export const shortName = (model: Model): string => (model.name || model.id).replace(/^[^/]+\//, '');

export function compareModels(models: Model[], { t, currency, memoryGb }: Options): CompareGroup[] {
    const textRow = (id: string, label: string, read: (model: Model) => string | null | undefined): CompareRow => (
        { id, label, cells: models.map(model => ({ text: read(model) || DASH, isBest: false })) }
    );
    const numberRow = (id: string, label: string, better: Better | null, read: (model: Model) => number | null, show: (value: number, model: Model) => string): CompareRow => {
        const values = models.map(read);
        const known = values.filter((value): value is number => value !== null);
        const best = better === 'more' ? Math.max(...known) : Math.min(...known);
        const hasBest = better !== null && known.length > 1 && known.some(value => value !== best);
        return { id, label, cells: values.map((value, i) => ({ text: value === null ? DASH : show(value, models[i]), isBest: hasBest && value === best })) };
    };
    const yesNo = (value: boolean | null | undefined) => (value == null ? null : value ? t('common.yes') : t('common.no'));

    const tokenPrice = (model: Model) => {
        const price = readPrice(mainApiPrice(model), currency);
        return price?.unit.kind === 'token' ? price : null;
    };
    const otherPrice = (model: Model) => {
        const entries = [tokenPrice(model) ? undefined : mainApiPrice(model), mainSubscription(model)];
        return entries.flatMap(entry => {
            const price = readPrice(entry, currency);
            return price ? [formatPrice(price, currency, t).short] : [];
        }).join(', ');
    };
    const cached = (model: Model) => {
        const entry = mainApiPrice(model);
        return entry ? readCachePrices(entry, currency)?.read ?? null : null;
    };
    const money = (value: number) => formatCurrency(value, currency);
    const perMillion = t('comparison.perMillion', { defaultValue: 'per 1M tokens' });

    const benchmarks = [...new Map(models.flatMap(model => (model.benchmarks ?? []).map(entry => [entry.name, entry] as const))).values()];
    const scoreOf = (model: Model, name: string) => {
        const score = model.benchmarks?.find(entry => entry.name === name)?.score;
        return score === undefined || score === '' || !Number.isFinite(Number(score)) ? null : Number(score);
    };

    const groups: CompareGroup[] = [
        {
            id: 'price',
            label: t('comparison.groups.price', { defaultValue: 'Price' }),
            rows: [
                numberRow('input', `${t('comparison.inputPrice', { defaultValue: 'Input' })} (${perMillion})`, 'less', model => tokenPrice(model)?.input ?? null, money),
                numberRow('output', `${t('comparison.outputPrice', { defaultValue: 'Output' })} (${perMillion})`, 'less', model => tokenPrice(model)?.output ?? null, money),
                numberRow('cached', `${t('comparison.cachedPrice', { defaultValue: 'Cached input' })} (${perMillion})`, 'less', cached, money),
                textRow('otherPrice', t('comparison.otherPrice', { defaultValue: 'Other prices' }), otherPrice),
            ],
        },
        {
            id: 'limits',
            label: t('comparison.groups.limits', { defaultValue: 'Size and limits' }),
            rows: [
                numberRow('context', t('comparison.technical.context'), 'more', contextTokens, shortCount),
                numberRow('maxOutput', t('detailPanel.meta.maxOutput', { defaultValue: 'Longest answer' }), 'more', model => model.max_output ?? null, shortCount),
                numberRow('parameters', t('comparison.technical.parameters'), null, parameterCount, shortCount),
                numberRow('memory', t('detailPanel.meta.memory', { defaultValue: 'Memory to run it (estimate)' }), 'less', memoryNeededGb, (value, model) => {
                    const fit = memoryFit(model, memoryGb);
                    return `${Math.ceil(value)} GB${fit ? ` (${fitLabel(fit, t)})` : ''}`;
                }),
            ],
        },
        {
            id: 'scores',
            label: t('comparison.groups.scores', { defaultValue: 'Scores' }),
            rows: benchmarks.map(entry => numberRow(
                `score:${entry.name}`, entry.name, SCORE_UNIT.test(entry.unit ?? '') ? 'more' : null,
                model => scoreOf(model, entry.name),
                value => `${value}${entry.unit === '%' ? '%' : entry.unit ? ` ${entry.unit}` : ''}`,
            )).sort((a, b) => known(b) - known(a)),
        },
        {
            id: 'use',
            label: t('comparison.groups.use', { defaultValue: 'Use' }),
            rows: [
                textRow('can', t('detailPanel.meta.canDo', { defaultValue: 'Supports' }), model => capabilitiesOf(model).map(capability => capabilityLabel(capability, t)).join(', ')),
                textRow('weights', t('comparison.capabilities.weights'), model => yesNo(model.hosting?.weights_available)),
                textRow('api', t('comparison.capabilities.api'), model => yesNo(model.hosting?.api_available)),
                textRow('license', t('comparison.license'), model => model.license?.name),
                textRow('commercial', t('comparison.commercialUse', { defaultValue: 'Commercial use' }), model => yesNo(commercialUseOf(model.license))),
            ],
        },
        {
            id: 'about',
            label: t('comparison.groups.about', { defaultValue: 'About' }),
            rows: [
                textRow('provider', t('table.provider', { defaultValue: 'Provider' }), model => model.provider),
                textRow('domain', t('comparison.technical.domain'), model => model.domain),
                textRow('released', t('table.releaseDate'), model => (model.release_date || model.updated_at ? formatReleaseDate(model) : null)),
                textRow('knowledge', t('detailPanel.meta.knowledge', { defaultValue: 'Trained on data until' }), model => model.knowledge_cutoff && fmtDate(model.knowledge_cutoff)),
                textRow('retires', t('comparison.retirement', { defaultValue: 'Retirement' }), model => {
                    const retirement = nextRetirement(model);
                    return retirement && `${retirement.host}: ${retirementText(retirement, t)}`;
                }),
                numberRow('downloads', t('comparison.downloads'), 'more', model => model.downloads || null, kfmt),
            ],
        },
    ];
    return groups
        .map(group => ({ ...group, rows: group.rows.filter(row => known(row) > 0) }))
        .filter(group => group.rows.length > 0);
}

const known = (row: CompareRow): number => row.cells.filter(cell => cell.text !== DASH).length;

const cellText = (text: string) => text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s+/g, ' ');

/** The table as Markdown, with the best values in bold. */
export function compareToMarkdown(models: Model[], groups: CompareGroup[]): string {
    const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
    return [
        line(['', ...models.map(model => cellText(shortName(model)))]),
        line(['---', ...models.map(() => '---')]),
        ...groups.flatMap(group => group.rows.map(row => line([
            cellText(row.label),
            ...row.cells.map(cell => (cell.isBest ? `**${cellText(cell.text)}**` : cellText(cell.text))),
        ]))),
    ].join('\n');
}
