import { describe, expect, it } from 'vitest';
import { mapGeminiModel } from './gemini';
import { mapCohereModel } from './cohere';
import { mapOpenAICompatModel } from './openai-compatible';
import { nvidiaFetcher } from './openai-compat-providers';

describe('mapGeminiModel', () => {
    it('maps a Gemini chat model as Multimodal with its token limit', () => {
        const model = mapGeminiModel({
            name: 'models/gemini-2.5-pro',
            displayName: 'Gemini 2.5 Pro',
            inputTokenLimit: 1048576,
            outputTokenLimit: 65536,
            supportedGenerationMethods: ['generateContent', 'countTokens'],
        });
        expect(model.id).toBe('google-gemini:gemini-2.5-pro');
        expect(model.name).toBe('Gemini 2.5 Pro');
        expect(model.provider).toBe('Google');
        expect(model.domain).toBe('Multimodal');
        expect(model.context_window).toBe('1048576');
    });

    it('separates embedding, image and video models', () => {
        expect(mapGeminiModel({ name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] }).domain).toBe('Embedding');
        expect(mapGeminiModel({ name: 'models/imagen-4.0-generate-001', supportedGenerationMethods: ['predict'] }).domain).toBe('ImageGen');
        expect(mapGeminiModel({ name: 'models/veo-3.0-generate-001', supportedGenerationMethods: ['predictLongRunning'] }).domain).toBe('VideoGen');
    });
});

describe('mapCohereModel', () => {
    it('maps chat, vision, classify and embed models to the right domain', () => {
        expect(mapCohereModel({ name: 'command-a-03-2025', endpoints: ['chat'], context_length: 256000 }).domain).toBe('LLM');
        expect(mapCohereModel({ name: 'command-a-vision-07-2025', endpoints: ['chat'], supports_vision: true }).domain).toBe('VLM');
        expect(mapCohereModel({ name: 'c4ai-aya-vision-32b', endpoints: ['chat'], supports_vision: true }).domain).toBe('VLM');
        expect(mapCohereModel({ name: 'embed-english-v3.0', endpoints: ['embed', 'classify'] }).domain).toBe('Embedding');
        expect(mapCohereModel({ name: 'rerank-v3.5', endpoints: ['rerank'] }).domain).toBe('Embedding');
    });

    it('keeps context length and endpoint tags', () => {
        const model = mapCohereModel({ name: 'command-r-plus', endpoints: ['chat'], context_length: 128000 });
        expect(model.id).toBe('cohere:command-r-plus');
        expect(model.context_window).toBe('128000');
        expect(model.tags).toContain('endpoint:chat');
    });
});

describe('nvidiaFetcher', () => {
    it('runs without an API key once the source is switched on', () => {
        expect(nvidiaFetcher.isEnabled({ dataSources: { 'nvidia-ngc': true } })).toBe(true);
        expect(nvidiaFetcher.isEnabled({ dataSources: {} })).toBe(false);
    });

    it('still key-gates providers that need a key', () => {
        const cfg = { key: 'groq', name: 'Groq', source: 'Groq', url: 'https://api.groq.com/openai/v1/models' };
        expect(mapOpenAICompatModel({ id: 'llama-3.3-70b-versatile' }, cfg).domain).toBe('LLM');
    });
});
