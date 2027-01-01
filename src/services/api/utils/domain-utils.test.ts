import { describe, expect, it } from 'vitest';
import { classifyImageInput, determineDomain, determineDomainFromTopics, isVisionOnly } from './domain-utils';
import { inferDomainFromId } from '../fetchers/providers/_shared';

describe('classifyImageInput', () => {
    it('labels general-purpose image-capable models Multimodal, not VLM', () => {
        expect(classifyImageInput('claude-sonnet-4-5')).toBe('Multimodal');
        expect(classifyImageInput('openai/gpt-4o')).toBe('Multimodal');
        expect(classifyImageInput('mistral-medium-latest')).toBe('Multimodal');
    });

    it('keeps dedicated vision-language families as VLM', () => {
        expect(classifyImageInput('llava-v1.6-34b')).toBe('VLM');
        expect(classifyImageInput('pixtral-large-latest')).toBe('VLM');
        expect(classifyImageInput('qwen/qwen2.5-vl-72b-instruct')).toBe('VLM');
        expect(classifyImageInput('llama-3.2-11b-vision-instruct')).toBe('VLM');
    });

    it('is always Multimodal when audio or video input is present too', () => {
        expect(classifyImageInput('some-vision-model', true)).toBe('Multimodal');
    });
});

describe('determineDomain', () => {
    it('uses exact Hugging Face task tags first', () => {
        expect(determineDomain(['transformers', 'image-text-to-text', 'conversational'])).toBe('VLM');
        expect(determineDomain(['any-to-any', 'text-generation'])).toBe('Multimodal');
        expect(determineDomain(['reinforcement-learning', 'stable-baselines3'])).toBe('Decision');
        expect(determineDomain(['robotics', 'lerobot'])).toBe('Decision');
        expect(determineDomain(['tabular-classification'])).toBe('Decision');
        expect(determineDomain(['time-series-forecasting'])).toBe('Decision');
    });

    it('no longer sends the multimodal tag to VLM', () => {
        expect(determineDomain(['multimodal'])).toBe('Multimodal');
        expect(determineDomain(['vision'])).toBe('VLM');
    });

    it('keeps the existing domains', () => {
        expect(determineDomain(['text-generation'])).toBe('LLM');
        expect(determineDomain(['text-to-image'])).toBe('ImageGen');
        expect(determineDomain([])).toBe('Other');
    });
});

describe('isVisionOnly', () => {
    it('is true for classifiers and detectors, however the source writes the tags', () => {
        expect(isVisionOnly('MobileNet V2', ['image classification', 'framework:tensorFlow2'])).toBe(true);
        expect(isVisionOnly('ResNet', ['pytorch', 'vision', 'scriptable'])).toBe(true);
        expect(isVisionOnly('YOLOv4', ['onnx', 'task:object-detection-segmentation'])).toBe(true);
        expect(isVisionOnly('Vision Transformer', ['computer vision'])).toBe(true);
    });

    it('is false for a vision-language model, and when nothing says so', () => {
        expect(isVisionOnly('PaliGemma', ['image classification', 'image-to-text'])).toBe(false);
        expect(isVisionOnly('LLaVA 1.6', ['vision'])).toBe(false);
        expect(isVisionOnly('Acme One', ['vision', 'text generation'])).toBe(false);
        expect(isVisionOnly('Acme One', ['api'])).toBe(false);
        expect(isVisionOnly('Acme One')).toBe(false);
    });
});

describe('determineDomainFromTopics', () => {
    it('maps decision and multimodal topics', () => {
        expect(determineDomainFromTopics(['reinforcement-learning', 'pytorch'])).toBe('Decision');
        expect(determineDomainFromTopics(['decision-transformer', 'transformers'])).toBe('Decision');
        expect(determineDomainFromTopics(['multimodal', 'llm'])).toBe('Multimodal');
        expect(determineDomainFromTopics(['llm'])).toBe('LLM');
    });
});

describe('inferDomainFromId', () => {
    it('separates Multimodal, VLM and Decision from plain LLM ids', () => {
        expect(inferDomainFromId('gpt-4o-mini')).toBe('Multimodal');
        expect(inferDomainFromId('gemini-2.5-pro')).toBe('Multimodal');
        expect(inferDomainFromId('llava-13b')).toBe('VLM');
        expect(inferDomainFromId('meta/llama-guard-4-12b')).toBe('Decision');
        expect(inferDomainFromId('omni-moderation-latest')).toBe('Decision');
        expect(inferDomainFromId('llama-3.3-70b-versatile')).toBe('LLM');
        expect(inferDomainFromId('nvidia/llama-3.1-nemoguard-8b-topic-control')).toBe('Decision');
        expect(inferDomainFromId('nvidia/nemotron-3.5-content-safety')).toBe('Decision');
        // "inkling" is not the Kling video model.
        expect(inferDomainFromId('thinkingmachines/inkling-2-mini')).toBe('LLM');
    });

    it('keeps the more specific audio, image and embedding rules first', () => {
        expect(inferDomainFromId('gpt-4o-transcribe')).toBe('ASR');
        expect(inferDomainFromId('gpt-image-1')).toBe('ImageGen');
        expect(inferDomainFromId('text-embedding-3-small')).toBe('Embedding');
        expect(inferDomainFromId('rerank-v3.5')).toBe('Embedding');
    });
});
