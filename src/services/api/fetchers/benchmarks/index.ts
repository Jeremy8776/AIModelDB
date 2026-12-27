/**
 * Leaderboards: sources of scores, not of models.
 *
 * A leaderboard names models in its own way and knows little else about them, so it never adds
 * a record. services/sync/BenchmarkService.ts matches its scores to models that are already known.
 */
import type { BenchmarkSource } from './types';
import { liveBenchSource } from './livebench';
import { lmArenaSource } from './lmarena';
import { mtebSource } from './mteb';
import { openLlmLeaderboardSource } from './open-llm-leaderboard';

export type { BenchmarkSource, ModelScores } from './types';
export const benchmarkSources: BenchmarkSource[] = [lmArenaSource, liveBenchSource, openLlmLeaderboardSource, mtebSource];
