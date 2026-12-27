import { describe, expect, it } from 'vitest';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { repairInflatedDownloads } from './downloadStats';
import { mergeRecords } from './mergeLogic';

const hf = (downloads: number | null, updated_at?: string) => model({ id: 'hf', source: 'HuggingFace', downloads, source_stats: undefined, updated_at });

describe('download totals on repeated merges', () => {
    it('follows the real count, however often a sync runs', () => {
        let stored = mergeRecords(hf(100), model({ id: 'aa-1', source: 'ArtificialAnalysis', downloads: null }));
        for (const count of [100, 110, 110, 120, 900]) {
            stored = mergeRecords(stored, hf(count));
            stored = mergeRecords(stored, model({ id: 'aa-1', source: 'ArtificialAnalysis', downloads: null }));
            expect(stored.downloads).toBe(count);
        }
    });

    it('adds the counts of two sources once each', () => {
        const github = model({ id: 'gh', source: 'GitHub', downloads: 40 });
        let stored = mergeRecords(hf(100), github);
        stored = mergeRecords(mergeRecords(stored, hf(100)), github);
        expect(stored.downloads).toBe(140);
    });

    it('takes a new count that has the same date, but not one that is older', () => {
        const stored = mergeRecords(hf(100, '2026-01-02'), hf(100, '2026-01-02'));
        expect(mergeRecords(stored, hf(900, '2026-01-02')).downloads).toBe(900);
        expect(mergeRecords(stored, hf(50, '2025-01-01')).downloads).toBe(100);
    });
});

describe('repairInflatedDownloads', () => {
    const inflated = model({
        downloads: 300, source: 'ArtificialAnalysis, HuggingFace',
        source_stats: { ArtificialAnalysis: { downloads: 200 }, HuggingFace: { downloads: 100 } },
    });

    it('drops the count credited to a source that never reports one, once', () => {
        const repaired = repairInflatedDownloads(inflated);
        expect(repaired.downloads).toBe(100);
        expect(repaired.source_stats).toEqual({ HuggingFace: { downloads: 100 } });
        expect(repairInflatedDownloads(repaired)).toBe(repaired);
    });

    it('leaves a record alone when the right value is not certain', () => {
        const onlyWrong = { ...inflated, source_stats: { ArtificialAnalysis: { downloads: 200 } } };
        const byHand = { ...inflated, editedFields: ['downloads'] };
        const real = { ...inflated, source_stats: { GitHub: { downloads: 200 }, HuggingFace: { downloads: 100 } } };
        for (const record of [onlyWrong, byHand, real]) expect(repairInflatedDownloads(record)).toBe(record);
    });
});
