/**
 * Open LLM Leaderboard scores, from the open-llm-leaderboard/contents dataset. The leaderboard
 * closed in 2025, so the list no longer changes. Each row names its Hugging Face repository.
 *
 * The app keeps its own copy after the first complete read (46 requests), because the scores are
 * needed in every sync: they must also reach models that are added later.
 */
import type { BenchmarkEntry } from '../../../../types';
import { loadEntityList, saveEntityList } from '../../../storage/entityStorage';
import { trackParts } from '../../utils/source-result';
import { readDatasetRows } from './hf-dataset';
import { BenchmarkSource, ModelScores, round } from './types';

const SOURCE = 'Open LLM Leaderboard';
/** Raise the number when mapOpenLlmRows changes, so that the scores are read again. */
const COPY_KEY = 'openLlmScores.1';

const COLUMNS: [column: string, label: string][] = [
    ['Average ⬆️', 'Open LLM average'],
    ['IFEval', 'IFEval'],
    ['BBH', 'BBH'],
    ['MATH Lvl 5', 'MATH Lvl 5'],
    ['GPQA', 'GPQA'],
    ['MUSR', 'MUSR'],
    ['MMLU-PRO', 'MMLU-PRO'],
];

export type OpenLlmRow = Record<string, unknown> & { fullname?: string };

/** One entry per repository, from its best row (a model can be listed once per precision). Pure. */
export function mapOpenLlmRows(rows: OpenLlmRow[]): ModelScores[] {
    const average = (row: OpenLlmRow) => Number(row[COLUMNS[0][0]] ?? -1);
    const best = new Map<string, OpenLlmRow>();
    for (const row of rows) {
        if (!row?.fullname || row.Flagged === true) continue;
        const key = row.fullname.toLowerCase();
        const seen = best.get(key);
        if (!seen || average(row) > average(seen)) best.set(key, row);
    }
    return Array.from(best.values()).map(row => ({
        name: row.fullname!,
        provider: row.fullname!.split('/')[0],
        domain: 'LLM' as const,
        hubId: row.fullname!,
        benchmarks: COLUMNS.flatMap(([column, label]): BenchmarkEntry[] => {
            const value = row[column];
            return typeof value === 'number' ? [{ name: label, score: round(value), unit: '%', source: SOURCE }] : [];
        }),
    }));
}

export const openLlmLeaderboardSource: BenchmarkSource = {
    id: 'open-llm-leaderboard',
    name: SOURCE,
    async fetch({ abortSignal }) {
        const copy = await loadEntityList(COPY_KEY).catch(() => null) as ModelScores[] | null;
        if (copy?.length) return { scores: copy, warnings: [] };
        const parts = trackParts();
        const rows = await readDatasetRows<OpenLlmRow>(
            { dataset: 'open-llm-leaderboard/contents', config: 'default', split: 'train' }, parts, abortSignal);
        const scores = mapOpenLlmRows(rows);
        const warnings = parts.finish(scores.length);
        // Without the copy the next sync reads the list again.
        if (!parts.failed && !abortSignal?.aborted) await saveEntityList(COPY_KEY, scores).catch(() => undefined);
        return { scores, warnings };
    },
};
