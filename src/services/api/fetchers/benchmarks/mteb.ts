/**
 * MTEB scores for embedding models, from the mteb/results dataset on Hugging Face.
 *
 * The dataset has over nine million rows, one for each model, task and language, and no overall
 * score. The app reads seven well-known English tasks, at least one of each kind, and shows them
 * by name. It does not make an average of its own: that would look like the official MTEB score.
 *
 * A model that was trained on a task has no fair score for it, so that row is left out.
 */
import { trackParts } from '../../utils/source-result';
import { readDatasetRows } from './hf-dataset';
import { BenchmarkSource, ModelScores, round } from './types';

const SOURCE = 'MTEB';

/** Task name in the dataset -> what it tests. */
const TASKS: Record<string, string> = {
    STSBenchmark: 'similarity',
    SciFact: 'retrieval',
    NFCorpus: 'retrieval',
    ArguAna: 'retrieval',
    Banking77Classification: 'classification',
    TwentyNewsgroupsClustering: 'clustering',
    AskUbuntuDupQuestions: 'reranking',
};

export interface MtebRow {
    task_name?: string;
    model_name?: string;
    score?: number | null;
    is_public?: boolean | null;
    trained_on?: boolean | null;
    experiments?: string | null;
}

/** One entry per model with its best score on each task (a model can have several revisions). Pure. */
export function mapMtebRows(rows: MtebRow[]): ModelScores[] {
    const byModel = new Map<string, { name: string; tasks: Map<string, number> }>();
    for (const row of rows) {
        const { task_name: task, model_name: name, score } = row || {};
        // `experiments` marks a run with changed settings, such as shortened vectors.
        if (!task || !TASKS[task] || !name?.includes('/') || typeof score !== 'number') continue;
        if (row.trained_on || row.is_public === false || row.experiments) continue;
        const key = name.toLowerCase();
        const model = byModel.get(key) ?? { name, tasks: new Map<string, number>() };
        model.tasks.set(task, Math.max(score, model.tasks.get(task) ?? 0));
        byModel.set(key, model);
    }
    return Array.from(byModel.values()).map(({ name, tasks }) => ({
        name,
        provider: name.split('/')[0],
        domain: 'Embedding' as const,
        hubId: name,
        benchmarks: Object.keys(TASKS).filter(task => tasks.has(task)).map(task => ({
            name: `MTEB ${task} (${TASKS[task]})`, score: round(tasks.get(task)! * 100), unit: '%', source: SOURCE,
        })),
    }));
}

export const mtebSource: BenchmarkSource = {
    id: 'mteb',
    name: SOURCE,
    async fetch({ abortSignal }) {
        const parts = trackParts();
        // All at once: a call takes half a second or, now and then, over ten. A task has about 300 rows.
        const rows = await Promise.all(Object.keys(TASKS).map(task => readDatasetRows<MtebRow>({
            dataset: 'mteb/results', config: 'default', split: 'train',
            where: `"task_name"='${task}' AND "split"='test' AND "subset"='default'`,
        }, parts, abortSignal)));
        const scores = mapMtebRows(rows.flat());
        return { scores, warnings: parts.finish(scores.length) };
    },
};
