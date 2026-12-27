/** Free, batch and TEE versions of an OpenRouter model are prices of one row. */
import { describe, expect, it } from 'vitest';
import { mapHuggingFaceModel } from '../services/api/fetchers/huggingface';
import { foldVariants, mapOpenRouterModel } from '../services/api/fetchers/providers/openrouter';
import type { Model } from '../types';
import { dedupe, performMergeBatch } from './mergeLogic';
import { baseOfVariantId } from './openRouterVariants';
import { mainApiPrice } from './priceFormat';

const NAMES: Record<string, string> = { free: ' (free)', batch: ' (batch)', tee: ' (TEE)' };
const row = (variant: '' | 'free' | 'batch' | 'tee', prompt: string): Model => mapOpenRouterModel({
    id: `z-ai/glm-5.3${variant && `:${variant}`}`, name: `Z.ai: GLM 5.3${NAMES[variant] ?? ''}`, hugging_face_id: 'zai-org/GLM-5.3',
    architecture: { input_modalities: ['text'], output_modalities: ['text'] }, pricing: { prompt, completion: prompt },
});
const base = row('', '0.000002');
const free = row('free', '0');
const batch = row('batch', '0.000001');
const tee = row('tee', '0.000003');
const hub = mapHuggingFaceModel({ id: 'zai-org/GLM-5.3', tags: ['text-generation'] });
const inputs = (model: Model) => model.pricing?.map(p => p.input);

describe('OpenRouter variants', () => {
    it('are known by their id, and only on OpenRouter', () => {
        expect(baseOfVariantId('openrouter:a/b:free')).toBe('openrouter:a/b');
        expect(baseOfVariantId('openrouter:a/b')).toBeNull();
        expect(baseOfVariantId('openrouter:a/b:thinking')).toBeNull();
        expect(baseOfVariantId('ollama:a/b:free')).toBeNull();
    });

    it('fold into their model, whatever the order, and keep every price', () => {
        const [model, ...rest] = foldVariants([free, batch, base, tee]);
        expect(rest).toEqual([]);
        expect(model).toMatchObject({ id: base.id, name: base.name, url: base.url });
        expect(inputs(model)).toEqual([2, 0, 1, 3]);
        expect(model.pricing?.map(p => p.model)).toContain('Z.ai: GLM 5.3 (free)');
    });

    it('keep their id but not the label when the model itself is not listed', () => {
        expect(foldVariants([free])).toMatchObject([{ id: free.id, name: 'Z.ai: GLM 5.3' }]);
    });

    it('never stand for the price of a model that has a standard one', () => {
        expect(mainApiPrice({ pricing: [...free.pricing!, ...base.pricing!] })?.input).toBe(2);
        expect(mainApiPrice(free)?.input).toBe(0);
    });

    it('join the stored model when rows were saved apart, and keep a favourite', () => {
        const rows = dedupe([{ ...free, isFavorite: true }, hub, tee, base, batch]);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ id: hub.id, source: 'HuggingFace, OpenRouter', isFavorite: true });
        expect(inputs(rows[0])?.sort()).toEqual([0, 1, 2, 3]);
        const again = performMergeBatch(rows, foldVariants([base, free, batch, tee]), true);
        expect(again).toMatchObject({ added: 0, updated: 1 });
        expect(again.models[0].pricing).toHaveLength(4);
    });

    it('go away when OpenRouter withdraws the offer', () => {
        const stored = foldVariants([base, free, batch]);
        const [model] = performMergeBatch(stored, foldVariants([base, batch]), true).models;
        expect(inputs(model)).toEqual([2, 1]);
    });
});
