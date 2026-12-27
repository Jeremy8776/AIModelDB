/**
 * Maps Artificial Analysis API V2 rows to Model records. Pure.
 *
 * The Free and Pro tiers return the same rows, with more fields on Pro, so every field past
 * id and name is optional. Rule: only state what the row holds. A missing value is left out,
 * never replaced by a default or a guess. In prices null means unknown and 0 means free.
 */

import { BenchmarkEntry, Domain, Model, Pricing } from '../../../types';
import { normalizeNameForMatch } from '../../../utils/format';
import { normalizeDate } from '../utils';
import { classifyImageInput } from '../utils/domain-utils';
import { UNKNOWN_LICENSE } from '../utils/license-utils';
import { COMMERCIAL_API_LICENSE, inferDomainFromId } from './providers/_shared';

export const AA_SOURCE = 'ArtificialAnalysis';

type Maybe<T> = T | null | undefined;

interface AaRow {
    id: string;
    name: string;
    slug?: Maybe<string>;
    release_date?: Maybe<string>;
    model_creator?: Maybe<{ name?: Maybe<string> }>;
}

interface AaModalities { text?: boolean; image?: boolean; video?: boolean; speech?: boolean }

export interface AaLanguageRow extends AaRow {
    evaluations?: Maybe<Record<string, Maybe<number>>>;
    artificial_analysis_intelligence_index_cost?: Maybe<{ total_cost?: Maybe<number>; cost_per_task?: Maybe<number> }>;
    pricing?: Maybe<{ price_1m_input_tokens?: Maybe<number>; price_1m_output_tokens?: Maybe<number>; price_1m_cache_hit_tokens?: Maybe<number> }>;
    performance_v3?: Maybe<{
        mean_output_tokens_per_second?: Maybe<number>;
        mean_time_to_first_token_seconds?: Maybe<number>;
    }>;
    // Pro
    context_window_tokens?: Maybe<number>;
    parameters?: Maybe<{ total?: Maybe<number>; active?: Maybe<number> }>;   // billions
    modalities?: Maybe<{ input?: Maybe<AaModalities>; output?: Maybe<AaModalities> }>;
    licensing?: Maybe<{ is_open_weights?: Maybe<boolean> }>;
    huggingface_url?: Maybe<string>;
    reasoning_model?: Maybe<boolean>;
    trusted_access?: Maybe<boolean>;
}

export interface AaMediaRow extends AaRow {
    elo?: Maybe<number>;
    ci_95?: Maybe<number>;
    // Pro
    rank?: Maybe<number>;
    samples?: Maybe<number>;
    price_per_1k_images?: Maybe<number>;
    price_per_minute?: Maybe<number>;
    price_per_1m_characters?: Maybe<number>;
    open_weights_url?: Maybe<string>;
}

export interface AaMediaKind {
    path: string;
    label: string;
    domain: Domain;
}

/** Index scores worth showing, by the end of their field name. */
const INDEXES: [field: string, label: string][] = [
    ['artificial_analysis_intelligence_index', 'Intelligence Index'],
    ['artificial_analysis_coding_index', 'Coding Index'],
    ['artificial_analysis_agentic_index', 'Agentic Index'],
    ['artificial_analysis_finance_and_accounting_index', 'Finance and Accounting Index'],
    ['artificial_analysis_strategy_and_ops_index', 'Strategy and Ops Index'],
    ['artificial_analysis_legal_index', 'Legal Index'],
    ['artificial_analysis_healthcare_and_medical_index', 'Healthcare and Medical Index'],
    ['artificial_analysis_engineering_index', 'Engineering Index'],
    ['artificial_analysis_economics_index', 'Economics Index'],
];

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function benchmark(name: string, score: Maybe<number>, unit?: string): BenchmarkEntry[] {
    return isNumber(score) ? [{ name, score, ...(unit ? { unit } : {}), source: AA_SOURCE }] : [];
}

function baseModel(row: AaRow, openWeights: boolean): Omit<Model, 'domain'> {
    return {
        id: `aa-${row.id}`,
        name: row.name,
        provider: row.model_creator?.name || 'Unknown',
        source: AA_SOURCE,
        url: null,
        repo: null,
        // Open weights says nothing about the terms, so the licence stays unknown.
        license: openWeights ? UNKNOWN_LICENSE : COMMERCIAL_API_LICENSE,
        updated_at: null,
        release_date: normalizeDate(row.release_date),
        parameters: null,
        context_window: null,
        indemnity: 'Unknown',
        data_provenance: null,
        usage_restrictions: [],
        hosting: { weights_available: openWeights, api_available: true, on_premise_friendly: openWeights },
        downloads: null,
    };
}

function describe(kind: string, facts: (string | false)[]): string {
    const known = facts.filter(Boolean);
    return `${kind} listed by Artificial Analysis.${known.length ? ` ${known.join(', ')}.` : ''}`;
}

export function mapAaLanguageModel(row: AaLanguageRow): Model {
    const input = row.modalities?.input;
    const scores = row.evaluations || {};
    const speed = row.performance_v3?.mean_output_tokens_per_second;
    const intelligence = scores.artificial_analysis_intelligence_index;
    const total = row.parameters?.total;

    const pricing: Pricing[] = [];
    const inputPrice = row.pricing?.price_1m_input_tokens;
    const outputPrice = row.pricing?.price_1m_output_tokens;
    if (isNumber(inputPrice) || isNumber(outputPrice)) {
        const cached = row.pricing?.price_1m_cache_hit_tokens;
        pricing.push({
            model: row.name,
            unit: '1M tokens',
            input: inputPrice ?? null,
            output: outputPrice ?? null,
            currency: 'USD',
            ...(isNumber(cached) ? { notes: `Cached input $${cached} per 1M tokens` } : {}),
        });
    }

    return {
        ...baseModel(row, row.licensing?.is_open_weights === true),
        domain: input?.image
            ? classifyImageInput(row.slug || row.name, !!(input.speech || input.video))
            : inferDomainFromId(row.slug || row.name, 'LLM'),
        // Each language model has its own page. Without a slug there is none: a shared url
        // would make the merge layer treat different models as one.
        url: row.slug ? `https://artificialanalysis.ai/models/${encodeURIComponent(row.slug)}` : null,
        description: describe('Language model', [
            isNumber(intelligence) && `Intelligence Index ${intelligence}`,
            isNumber(speed) && `${Math.round(speed)} output tokens per second`,
        ]),
        pricing,
        parameters: isNumber(total) ? `${total}B` : null,
        context_window: isNumber(row.context_window_tokens) ? String(row.context_window_tokens) : null,
        tags: [
            'benchmarked', 'text llm',
            ...(row.reasoning_model ? ['reasoning'] : []),
            ...(row.trusted_access ? ['restricted-access'] : []),
        ],
        benchmarks: [
            ...INDEXES.flatMap(([field, label]) => benchmark(label, scores[field], 'score')),
            ...benchmark('Output speed', speed, 'tokens/s'),
            ...benchmark('Time to first token', row.performance_v3?.mean_time_to_first_token_seconds, 's'),
            ...benchmark('Intelligence Index cost per task', row.artificial_analysis_intelligence_index_cost?.cost_per_task, 'USD'),
        ],
        repo: row.huggingface_url || null,
    };
}

/** The headline score of a record: the Intelligence Index, or the Elo of its arena. */
const headlineScore = (model: Model): number =>
    Number(model.benchmarks?.find(b => b.name === 'Intelligence Index' || b.name.endsWith(' Elo'))?.score ?? -Infinity);

/**
 * One list holds a model once per reasoning setting: "GPT-6 (low)", "GPT-6 (high)".
 * They are one model, so the best scoring row stands for it. Without this the merge would
 * mix the scores of several settings.
 */
export function bestRowPerModel(models: Model[]): Model[] {
    const best = new Map<string, Model>();
    for (const model of models) {
        const key = `${model.provider}|${normalizeNameForMatch(model.name) || model.id}`;
        const kept = best.get(key);
        if (!kept || headlineScore(model) > headlineScore(kept)) best.set(key, model);
    }
    return Array.from(best.values());
}

export function mapAaMediaModel(row: AaMediaRow, kind: AaMediaKind): Model {
    const prices: [Maybe<number>, Pick<Pricing, 'unit' | 'flat' | 'input' | 'notes'>][] = [
        [row.price_per_1k_images, { unit: '1K images', flat: row.price_per_1k_images }],
        [row.price_per_minute, { unit: 'minute of video', flat: row.price_per_minute }],
        [row.price_per_1m_characters, { unit: '1M characters', input: row.price_per_1m_characters, notes: 'Per 1M characters of input text' }],
    ];
    return {
        ...baseModel(row, !!row.open_weights_url),
        domain: kind.domain,
        description: describe(`${kind.label} model`, [
            isNumber(row.rank) && `Arena rank ${row.rank}`,
            isNumber(row.elo) && `Elo ${Math.round(row.elo)}${isNumber(row.ci_95) ? ` (±${Math.round(row.ci_95)})` : ''}`,
        ]),
        pricing: prices.filter(([amount]) => isNumber(amount)).map(([, price]) => ({ model: row.name, currency: 'USD', ...price })),
        tags: ['benchmarked', kind.label.toLowerCase()],
        // The arena is in the name: one model can be ranked in several arenas.
        benchmarks: [
            ...benchmark(`${kind.label} Elo`, row.elo, 'elo'),
            ...benchmark(`${kind.label} rank`, row.rank, 'rank'),
        ],
        ...(row.open_weights_url ? { links: [{ label: 'Open weights', url: row.open_weights_url }] } : {}),
    };
}
