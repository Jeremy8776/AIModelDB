/**
 * LiveBench scores, from the CSV tables in github.com/LiveBench/livebench.github.io.
 *
 * Each release has `table_<date>.csv` (one row per model, one column per task) and
 * `categories_<date>.json` (which tasks make up a category). As on the site, a category is the
 * mean of its tasks and the overall score is the mean of the categories. A model that misses a
 * task gets no score for that category, and no overall score.
 */
import type { BenchmarkEntry } from '../../../../types';
import { parseCSV } from '../../../../utils/format';
import { fetchSourceJson, fetchSourceText } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';
import { gitHubApiUrl, gitHubHeaders } from '../mcp/_shared';
import { BenchmarkSource, ModelScores, round } from './types';

const SOURCE = 'LiveBench';
const REPO = 'LiveBench/livebench.github.io';
const RAW_BASE = `https://raw.githubusercontent.com/${REPO}/main/public`;

const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/** The table has no vendor column, and a model from an upload hub is matched only with one. */
const VENDORS: [prefix: RegExp, vendor: string][] = [
    [/^claude/i, 'anthropic'], [/^(gpt|o\d)/i, 'openai'], [/^(gemini|gemma)/i, 'google'], [/^grok/i, 'xai'],
    [/^deepseek/i, 'deepseek'], [/^qwen/i, 'qwen'], [/^glm/i, 'zai'], [/^kimi/i, 'moonshotai'], [/^minimax/i, 'minimax'],
    [/^(mistral|devstral|magistral)/i, 'mistral'], [/^llama/i, 'meta'],
];
const vendorOf = (name: string): string | null => VENDORS.find(([prefix]) => prefix.test(name))?.[1] ?? null;

/** "claude-opus-4-5-20251101-thinking-64k-high-effort" -> "claude-opus-4-5" */
export function liveBenchModelName(raw: string): string {
    return raw
        .replace(/-(?:(?:x?high|medium|low|max|min(?:imal)?|no)-effort|(?:no)?thinking(?:-(?:auto|\d+k))?|(?:non-?)?reasoning)(?=-|$)/gi, '')
        .replace(/-(?:20\d{6}|20\d{2}-\d{2}-\d{2})(?=-|$)/, '')
        // Not "max": that ends real names, such as qwen3-max.
        .replace(/-(?:x?high|medium|low|minimal)$/i, '');
}

/** One entry per model, from its best setting. Pure. */
export function mapLiveBench(csv: string, categories: Record<string, string[]>): ModelScores[] {
    const best = new Map<string, { overall: number; entry: ModelScores }>();
    for (const row of parseCSV(csv)) {
        if (!row.model) continue;
        const byCategory = Object.entries(categories).flatMap(([label, tasks]) => {
            const values = tasks.map(task => (row[task]?.trim() ? Number(row[task]) : NaN));
            return values.length > 0 && values.every(Number.isFinite) ? [{ label, score: mean(values) }] : [];
        });
        if (byCategory.length === 0) continue;
        const isWhole = byCategory.length === Object.keys(categories).length;
        const overall = isWhole ? mean(byCategory.map(c => c.score)) : -1;
        const name = liveBenchModelName(row.model);
        const seen = best.get(name);
        if (seen && seen.overall >= overall) continue;
        const benchmarks: BenchmarkEntry[] = [
            ...(isWhole ? [{ label: 'overall', score: overall }] : []), ...byCategory,
        ].map(({ label, score }) => ({ name: `LiveBench ${label}`, score: round(score), unit: '%', source: SOURCE }));
        best.set(name, { overall, entry: { name, provider: vendorOf(name), domain: 'LLM', benchmarks } });
    }
    return Array.from(best.values()).map(({ entry }) => entry);
}

export const liveBenchSource: BenchmarkSource = {
    id: 'livebench',
    name: SOURCE,
    async fetch({ gitHubToken, abortSignal: signal }) {
        const listing = await fetchSourceJson<unknown>(
            gitHubApiUrl(`/repos/${REPO}/contents/public`), { headers: gitHubHeaders(gitHubToken), signal });
        const names = requireList<{ name?: string }>(listing, 'GitHub').map(file => file?.name || '');
        const release = names
            .map(name => name.match(/^table_(\d{4}_\d{2}_\d{2})\.csv$/)?.[1])
            .filter((date): date is string => !!date && names.includes(`categories_${date}.json`))
            .sort()
            .pop();
        if (!release) throw new Error(`${SOURCE} has no results table this app can read.`);
        const [csv, categories] = await Promise.all([
            fetchSourceText(`${RAW_BASE}/table_${release}.csv`, { signal }),
            fetchSourceJson<Record<string, string[]>>(`${RAW_BASE}/categories_${release}.json`, { signal }),
        ]);
        return { scores: mapLiveBench(csv, categories), warnings: [] };
    },
};
