import { describe, expect, it } from 'vitest';
import { missingModelFields } from './missingFields';
import { completeModel } from '../services/mcp/agentFixtures.test-utils';

describe('missingModelFields', () => {
    it('expects parameters and context window of every chat-style domain', () => {
        for (const domain of ['LLM', 'VLM', 'Multimodal'] as const) {
            expect(missingModelFields(completeModel({ domain, parameters: null, context_window: null })))
                .toEqual(['parameters', 'context_window']);
        }
        expect(missingModelFields(completeModel({ domain: 'ImageGen', parameters: null, context_window: null }))).toEqual(['parameters']);
        expect(missingModelFields(completeModel({ domain: 'TTS', parameters: null, context_window: null }))).toEqual([]);
    });

    it('does not ask for the context window of a computer vision model', () => {
        const model = { domain: 'VLM' as const, parameters: null, context_window: null };
        expect(missingModelFields(completeModel({ ...model, name: 'MobileNet V2', tags: ['image classification'] }))).toEqual(['parameters']);
        expect(missingModelFields(completeModel({ ...model, name: 'LLaVA', tags: ['vision'] }))).toEqual(['parameters', 'context_window']);
    });
});
