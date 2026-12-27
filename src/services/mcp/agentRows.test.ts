import { describe, expect, it } from 'vitest';
import { missingModelFields } from './agentRows';
import { completeModel } from './agentFixtures.test-utils';

describe('missingModelFields', () => {
    it('expects parameters and context window of every chat-style domain', () => {
        for (const domain of ['LLM', 'VLM', 'Multimodal'] as const) {
            expect(missingModelFields(completeModel({ domain, parameters: null, context_window: null })))
                .toEqual(['parameters', 'context_window']);
        }
        expect(missingModelFields(completeModel({ domain: 'ImageGen', parameters: null, context_window: null }))).toEqual(['parameters']);
        expect(missingModelFields(completeModel({ domain: 'TTS', parameters: null, context_window: null }))).toEqual([]);
    });
});
