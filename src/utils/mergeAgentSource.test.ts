/** Merge rules added for agent writes: source order, placeholder scope, link case repair. */
import { describe, expect, it } from 'vitest';
import type { LicenseInfo, Model } from '../types';
import { mergeRecords, primarySource } from './mergeLogic';

const licence = (name: string, type: LicenseInfo['type'] = 'Custom'): LicenseInfo =>
    ({ name, type, commercial_use: false, attribution_required: false, share_alike: false, copyleft: false });

const model = (over: Partial<Model>): Model => ({
    id: 'm1', name: 'qwen4', provider: 'Qwen', domain: 'LLM', source: 'openrouter',
    url: null, repo: null, license: licence('Apache-2.0', 'OSI'), tags: [], links: [], ...over,
} as Model);

describe('agent source credit', () => {
    it('never becomes the primary source', () => {
        expect(primarySource('mcp-agent, openrouter')).toBe('openrouter');
        expect(primarySource('mcp-agent')).toBe('');
        const merged = mergeRecords(model({ source: 'openrouter' }), model({ source: 'mcp-agent' }));
        expect(merged.source).toBe('openrouter, mcp-agent');
    });

    it('does not double-count downloads for a record stored with the agent first', () => {
        const stored = model({ source: 'mcp-agent, openrouter', downloads: 500, source_stats: { openrouter: { downloads: 500 } } });
        const merged = mergeRecords(stored, model({ source: 'openrouter', downloads: 600, updated_at: '2026-01-01' }));
        expect(merged.downloads).toBe(600);
        expect(merged.source_stats).not.toHaveProperty('mcp-agent');
    });
});

describe('placeholders', () => {
    it('keeps the stored placeholder licence when the incoming one is also a placeholder', () => {
        const stored = model({ license: { ...licence('Open Weights', 'OSI'), commercial_use: true } });
        const merged = mergeRecords(stored, model({ license: licence('license:other') }));
        expect(merged.license).toMatchObject({ name: 'Open Weights', type: 'OSI', commercial_use: true });
    });

    it('treats "None" as a real value for free-text facts such as indemnity', () => {
        const merged = mergeRecords(model({ indemnity: 'VendorProgram' }), model({ indemnity: 'None' }));
        expect(merged.indemnity).toBe('None');
    });
});

describe('links', () => {
    it('repairs a link stored lowercased when a source sends the real casing', () => {
        const stored = model({ links: [{ label: 'Hugging Face', url: 'https://huggingface.co/meta-llama/metallama-3-8b' }] });
        const merged = mergeRecords(stored, model({ links: [{ label: 'HF', url: 'https://huggingface.co/meta-llama/MetaLlama-3-8B' }] }));
        expect(merged.links).toEqual([{ label: 'Hugging Face', url: 'https://huggingface.co/meta-llama/MetaLlama-3-8B' }]);
    });
});
