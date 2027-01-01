import { describe, expect, it } from 'vitest';
import {
    DEFAULT_MCP_SOURCES,
    DEFAULT_MODEL_SOURCES,
    DEFAULT_SKILL_SOURCES,
    getSourcesForSurface,
    getSourceCategorySummary,
    getSourceDedupeStrategy,
    MCP_SOURCES,
    MODEL_SOURCES,
    SKILL_SOURCES,
} from './entitySources';

function expectUniqueKeys(sources: Array<{ key: string }>) {
    const keys = sources.map(source => source.key);
    expect(new Set(keys).size).toBe(keys.length);
}

function expectDefaultsOnlyAvailable(
    sources: Array<{ key: string; status: 'available' | 'planned' }>,
    defaults: Record<string, boolean>,
    off: string[] = []
) {
    const availableKeys = sources.filter(source => source.status === 'available').map(source => source.key).sort();
    expect(Object.keys(defaults).sort()).toEqual(availableKeys);
    expect(Object.keys(defaults).filter(key => !defaults[key])).toEqual(off);
}

function expectAvailable(sources: Array<{ key: string; status: 'available' | 'planned' }>, keys: string[]) {
    for (const key of keys) {
        expect(sources.find(source => source.key === key)?.status, key).toBe('available');
    }
}

describe('entity source catalogs', () => {
    it('lists the model sources, all wired, and all on by default except Civitai', () => {
        expectAvailable(MODEL_SOURCES, [
            'google-gemini', 'cohere', 'nvidia-ngc', 'onnx-model-zoo', 'kaggle', 'tensorflow-hub', 'qualcomm-ai-hub',
            'apple-coreml', 'torch-hub', 'replicate', 'lmarena', 'open-llm-leaderboard', 'livebench',
            'mteb', 'azure-ai-foundry', 'aws-bedrock',
        ]);
        // CONTRIBUTING.md: these two stay out until there is a product decision.
        for (const key of ['modelscope', 'runcomfy']) expect(MODEL_SOURCES.some(source => source.key === key)).toBe(false);
        expect(MODEL_SOURCES.some(source => source.key === 'openrouter')).toBe(true);
        expectUniqueKeys(MODEL_SOURCES);
        // Owner decision, 01/01/2027: Civitai holds adult content, so a new user switches it on.
        expectDefaultsOnlyAvailable(MODEL_SOURCES, DEFAULT_MODEL_SOURCES, ['civitai']);
    });

    it('lists the MCP sources, all wired and on by default', () => {
        expectAvailable(MCP_SOURCES, [
            'crates', 'reference-servers', 'awesome-mcp', 'docker', 'docker-hub-mcp', 'cloudflare', 'microsoft', 'apify', 'pulsemcp',
        ]);
        expect(MCP_SOURCES.some(source => source.key === 'pypi')).toBe(true);
        expectUniqueKeys(MCP_SOURCES);
        expectDefaultsOnlyAvailable(MCP_SOURCES, DEFAULT_MCP_SOURCES);
    });

    it('lists the skills sources, all wired', () => {
        expectAvailable(SKILL_SOURCES, [
            'awesome-cursorrules', 'cline-rules', 'system-prompts-github', 'goose-extensions', 'huggingface-skills', 'skills-directory',
            'agentskills-to', 'awesome-chatgpt-prompts', 'aider-conventions',
        ]);
        expect(SKILL_SOURCES.some(source => source.key === 'skills-directory')).toBe(true);
        expectUniqueKeys(SKILL_SOURCES);
        // Owner decision, 01/01/2027: these two made up 73% of the list and were mostly of little use.
        expectDefaultsOnlyAvailable(SKILL_SOURCES, DEFAULT_SKILL_SOURCES, ['agentskills-to', 'awesome-chatgpt-prompts']);
    });

    it('uses the full catalog for settings and onboarding display surfaces', () => {
        for (const category of ['models', 'mcp', 'skills'] as const) {
            const settingsSources = getSourcesForSurface('settings', category);
            const onboardingSources = getSourcesForSurface('onboarding', category);

            expect(settingsSources.map(source => source.key)).toEqual(onboardingSources.map(source => source.key));
            // Product decision, 27/12/2026: the app lists only sources that work, with no "Soon" entries.
            expect(onboardingSources.filter(source => source.status === 'planned')).toEqual([]);
            expect(onboardingSources.every(source => source.isSelectable === (source.status === 'available'))).toBe(true);
        }
    });

    it('summarizes category counts and dedupe strategy for source tabs', () => {
        const modelSummary = getSourceCategorySummary('models');

        expect(modelSummary.total).toBe(MODEL_SOURCES.length);
        expect(modelSummary.available).toBe(DEFAULT_MODEL_SOURCES && Object.keys(DEFAULT_MODEL_SOURCES).length);
        expect(modelSummary.planned).toBe(MODEL_SOURCES.length - modelSummary.available);
        expect(getSourceDedupeStrategy('models')).toContain('id/repo/url');
        expect(getSourceDedupeStrategy('mcp')).toContain('server id');
        expect(getSourceDedupeStrategy('skills')).toContain('skill id');
    });
});
