import { describe, expect, it } from 'vitest';
import { formatParameterCount, inferParametersFromNameTags as infer, modelSize } from './parameter-utils';

describe('inferParametersFromNameTags', () => {
    it.each([
        ['Qwen/Qwen3-0.6B', '0.6B'], ['Qwen/Qwen2.5-1.5B-Instruct', '1.5B'], ['EleutherAI/pythia-2.8b', '2.8B'],
        ['meta-llama/Llama-3.1-70B', '70B'], ['openai/gpt-oss-120b', '120B'], ['HuggingFaceTB/SmolLM2-135M', '135M'],
        ['mistralai/Mixtral-8x7B-v0.1', '56B'], ['acme/giant-1.5T', '1.5T'], ['Qwen3-30B-A3B', '30B'], ['acme/model_7b_chat', '7B'],
    ])('%s is %s', (name, size) => expect(infer(name)).toBe(size));

    it('leaves out what is not a size', () => {
        for (const name of ['acme/chat-1M', 'laion/CLIP-ViT-B-32-laion2B-s34B-b79K', 'google/gemma-3n-E4B-it', 'acme/model-4bit', 'acme/bitnet-1.58bit', 'acme/long-4m-context']) {
            expect(infer(name), name).toBeUndefined();
        }
        expect(infer('Qwen/Qwen2.5-7B-Instruct-1M')).toBe('7B');
    });

    it('reads a tag only when the whole tag is a size', () => {
        expect(infer('BlinkDL/rwkv7-g1', ['dataset:cerebras/SlimPajama-627B', '1m-context'])).toBeUndefined();
        expect(infer('acme/one', ['text-generation', '13b'])).toBe('13B');
    });
});

describe('modelSize', () => {
    it('takes the published count when there is no size in the name, or a similar one', () => {
        expect(modelSize('org/all-MiniLM-L6-v2', [], { parameters: { I64: 512, F32: 22713216 }, total: 22713728 })).toBe('22.7M');
        expect(modelSize('Qwen/Qwen3-0.6B', [], { total: 751632384 })).toBe('752M');
        expect(modelSize('meta-llama/Llama-3.1-8B', [], { total: 8030261248 })).toBe('8.03B');
    });

    it('keeps the name when the count is far off, and trusts no packed file', () => {
        expect(modelSize('acme/Ornith-1.0-35B', [], { total: 1_000_000 })).toBe('35B');
        expect(modelSize('acme/one-4bit', [], { parameters: { U32: 9e8, F16: 1e8 }, total: 1e9 })).toBeNull();
        expect(modelSize('acme/one', [])).toBeNull();
    });
});

describe('formatParameterCount', () => {
    it('picks the unit', () => {
        expect([7e9, 999.9e6, 1.2e12, 405e9, 3.5e5, 20].map(formatParameterCount)).toEqual(['7B', '1B', '1.2T', '405B', '0.35M', null]);
    });
});
