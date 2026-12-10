import { describe, expect, it } from 'vitest';
import { mapOnnxManifest } from './onnx-model-zoo';

const row = (model: string, path: string, opset: number) => ({
    model, model_path: path, opset_version: opset, metadata: { model_bytes: 1000, tags: ['vision'] },
});

describe('mapOnnxManifest', () => {
    it('keeps one record per model, from the highest opset', () => {
        const models = mapOnnxManifest([
            row('ResNet50', 'validated/vision/classification/resnet/model/resnet50-v1-7.onnx', 7),
            row('ResNet50', 'validated/vision/classification/resnet/model/resnet50-v1-12.onnx', 12),
            row('ResNet101', 'validated/vision/classification/resnet/model/resnet101-v1-7.onnx', 7),
        ]);
        expect(models).toHaveLength(2);
        const resnet50 = models.find(m => m.name === 'ResNet50')!;
        expect(resnet50.analytics?.opset_version).toBe(12);
        expect(resnet50.url).toContain('resnet50-v1-12.onnx');
    });

    it('gives every record a unique url and no shared repo, so the merge layer keeps them apart', () => {
        const models = mapOnnxManifest([
            row('ResNet50', 'validated/vision/classification/resnet/model/resnet50-v1-12.onnx', 12),
            row('ResNet101', 'validated/vision/classification/resnet/model/resnet101-v1-7.onnx', 7),
        ]);
        expect(new Set(models.map(m => m.url)).size).toBe(2);
        expect(models.every(m => m.repo === null)).toBe(true);
    });

    it('maps domain from the folder layout and marks weights as open', () => {
        const [text] = mapOnnxManifest([row('BERT-Squad', 'validated/text/machine_comprehension/bert-squad/model/bertsquad-10.onnx', 10)]);
        const [sr] = mapOnnxManifest([row('Super_Resolution', 'validated/vision/super_resolution/sub_pixel_cnn_2016/model/super-resolution-10.onnx', 10)]);
        const [cls] = mapOnnxManifest([row('MobileNet', 'validated/vision/classification/mobilenet/model/mobilenetv2-12.onnx', 12)]);
        expect(text.domain).toBe('LLM');
        expect(sr.domain).toBe('Upscaler');
        expect(cls.domain).toBe('Vision');
        expect(cls.license.name).toBe('Apache-2.0');
        expect(cls.hosting.weights_available).toBe(true);
    });
});
