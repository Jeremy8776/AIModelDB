/**
 * LMArena (Chatbot Arena) ratings, from the lmarena-ai/leaderboard-dataset on Hugging Face.
 * One config per arena, each with a `latest` split. Only the "overall" category is read.
 */
import type { Domain } from '../../../../types';
import { normalizeNameForMatch } from '../../../../utils/format';
import { trackParts } from '../../utils/source-result';
import { readDatasetRows } from './hf-dataset';
import { BenchmarkSource, ModelScores, round } from './types';

const SOURCE = 'LMArena';

const ARENAS: { config: string; label: string; domain: Domain }[] = [
    { config: 'text', label: 'Arena Text', domain: 'LLM' },
    { config: 'webdev', label: 'Arena WebDev', domain: 'LLM' },
    { config: 'vision', label: 'Arena Vision', domain: 'LLM' },
    { config: 'text_to_image', label: 'Arena Text to Image', domain: 'ImageGen' },
    { config: 'text_to_video', label: 'Arena Text to Video', domain: 'VideoGen' },
];

export interface ArenaRow {
    model_name: string;
    organization?: string | null;
    rating?: number | null;
    category?: string | null;
}

/** One entry per model, with the best rating of its settings ("(High)", "(Max)"). Pure. */
export function mapArenaRows(rows: ArenaRow[], label: string, domain: Domain): ModelScores[] {
    const best = new Map<string, { row: ArenaRow; rating: number }>();
    for (const row of rows) {
        if (!row?.model_name || typeof row.rating !== 'number' || (row.category && row.category !== 'overall')) continue;
        const key = normalizeNameForMatch(row.model_name);
        const seen = best.get(key);
        if (!seen || row.rating > seen.rating) best.set(key, { row, rating: row.rating });
    }
    return Array.from(best.values()).map(({ row, rating }) => ({
        name: row.model_name,
        provider: row.organization || null,
        domain,
        benchmarks: [{ name: label, score: round(rating, 0), unit: 'elo', source: SOURCE }],
    }));
}

export const lmArenaSource: BenchmarkSource = {
    id: 'lmarena',
    name: SOURCE,
    async fetch({ abortSignal }) {
        const parts = trackParts();
        const scores: ModelScores[] = [];
        for (const { config, label, domain } of ARENAS) {
            const rows = await readDatasetRows<ArenaRow>(
                { dataset: 'lmarena-ai/leaderboard-dataset', config, split: 'latest', where: `"category"='overall'` }, parts, abortSignal);
            scores.push(...mapArenaRows(rows, label, domain));
        }
        return { scores, warnings: parts.finish(scores.length) };
    },
};
