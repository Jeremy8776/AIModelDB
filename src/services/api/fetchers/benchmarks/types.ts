import type { BenchmarkEntry, Domain } from '../../../../types';

/** The scores one leaderboard gives one model. */
export interface ModelScores {
    /** The model's name on the leaderboard. */
    name: string;
    provider?: string | null;
    domain: Domain;
    /** "owner/model" when the leaderboard names the Hugging Face repository. */
    hubId?: string;
    benchmarks: BenchmarkEntry[];
}

export interface BenchmarkFetchOptions {
    gitHubToken?: string;
    abortSignal?: AbortSignal;
}

export interface BenchmarkSource {
    /** EntitySource.key, which is also the settings switch. */
    id: string;
    name: string;
    fetch(options: BenchmarkFetchOptions): Promise<{ scores: ModelScores[]; warnings: string[] }>;
}

export const round = (value: number, digits = 1): number => Number(value.toFixed(digits));
