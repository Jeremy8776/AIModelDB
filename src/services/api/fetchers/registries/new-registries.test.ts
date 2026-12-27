import { afterEach, describe, expect, it, vi } from 'vitest';
import { SELECTABLE_DOMAINS } from '../../../../types';
import { performMergeBatch } from '../../../../utils/mergeLogic';
import { mapReplicateModel } from '../providers/replicate';
import { mapHuggingFaceModel } from '../huggingface';
import { appleCoreMlFetcher, withoutUsageTags } from './hub-orgs';
import { isTensorFlowModel, kaggleFetcher, KaggleModel, mapKaggleModel } from './kaggle';
import { mapTorchHubPage } from './torch-hub';

const kaggle = (ref: string, over: Partial<KaggleModel> = {}): KaggleModel => ({ ref, title: ref.split('/')[1], author: 'Google', ...over });

afterEach(() => vi.unstubAllGlobals());

describe('domains', () => {
    it('never files a model under the legacy label that no filter offers', () => {
        const page = '---\nlayout: hub_detail\ntitle: ResNet\ntags: [vision, scriptable]\n---\n';
        const domains = [
            mapTorchHubPage('resnet.md', page)!.domain,
            ...['image classification', 'object detection', 'image segmentation'].map(name => mapKaggleModel(kaggle('a/b', { tags: [{ name }] })).domain),
        ];
        expect(domains).toEqual(['VLM', 'VLM', 'VLM', 'VLM']);
        expect(domains.every(domain => SELECTABLE_DOMAINS.includes(domain))).toBe(true);
    });

    it('files a Kaggle image generator as one', () => {
        expect(mapKaggleModel(kaggle('deepmind/biggan', { tags: [{ name: 'image' }, { name: 'image generator' }] })).domain).toBe('ImageGen');
    });
});

describe('fetching', () => {
    const reply = (body: unknown, headers?: Record<string, string>) => new Response(JSON.stringify(body), { headers });

    it('keeps the Kaggle pages it has when a later one has another format', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(reply({ models: [kaggle('google/one')], nextPageToken: 'x' }))
            .mockResolvedValueOnce(reply({ error: 'oops' })));
        const result = await kaggleFetcher.fetch({ dataSources: {} });
        expect(result.complete.map(model => model.name)).toEqual(['one']);
        expect(result.warnings?.[0]).toMatch(/1 of 2 requests failed/);
    });

    it('says so when an organisation has more models than one page', async () => {
        const next = '<https://huggingface.co/api/models?cursor=2>; rel="next"';
        vi.stubGlobal('fetch', vi.fn(async () => reply([{ id: 'apple/one' }], { link: next })));
        expect((await appleCoreMlFetcher.fetch({ dataSources: {} })).warnings?.[0]).toMatch(/not complete/);
        vi.stubGlobal('fetch', vi.fn(async () => reply([{ id: 'apple/one' }])));
        expect((await appleCoreMlFetcher.fetch({ dataSources: {} })).warnings).toBeUndefined();
    });
});

describe('mapKaggleModel', () => {
    it('maps tags, frameworks and votes, and never reports votes as downloads', () => {
        const model = mapKaggleModel(kaggle('google/mobilenet-v2', {
            tags: [{ name: 'image classification' }], voteCount: 560,
            instances: [{ framework: 'tensorFlow2', licenseName: 'Apache 2.0' }, { framework: 'tensorFlow2', licenseName: 'Apache 2.0' }],
        }));
        expect(model).toMatchObject({ id: 'kaggle:google/mobilenet-v2', domain: 'VLM', downloads: null, analytics: { votes: 560 } });
        expect(model.license.name).toBe('Apache-2.0');
        expect(model.tags).toEqual(['image classification', 'framework:tensorFlow2']);
    });

    it('reads the licences Kaggle spells out, and leaves mixed or unnamed ones unknown', () => {
        const licenseOf = (...names: string[]) => mapKaggleModel(kaggle('a/b', { instances: names.map(licenseName => ({ licenseName })) })).license.name;
        expect(licenseOf('Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)')).toBe('CC-BY-NC-4.0');
        expect(licenseOf('CC0: Public Domain')).toBe('CC0-1.0');
        expect(licenseOf('Other (specified in description)')).toBe('Unknown');
        expect(licenseOf('MIT', 'Apache 2.0')).toBe('Unknown');
    });

    it('keeps two models apart whose titles end the same after a slash', () => {
        const rows = ['faster_rcnn', 'mask_rcnn'].map(name => mapKaggleModel(kaggle(`tensorflow/${name}`, { title: `${name}/inception_resnet_v2` })));
        expect(performMergeBatch([], rows, true).models).toHaveLength(2);
    });

    it('tells TensorFlow models from the rest', () => {
        expect(isTensorFlowModel(kaggle('a/b', { instances: [{ framework: 'tfLite' }] }))).toBe(true);
        expect(isTensorFlowModel(kaggle('a/b', { instances: [{ framework: 'pyTorch' }] }))).toBe(false);
    });
});

describe('withoutUsageTags', () => {
    it('files a detector tagged "robotics" by its task, and keeps real robot models', () => {
        const domainOf = (pipeline_tag: string) =>
            mapHuggingFaceModel(withoutUsageTags({ id: 'qualcomm/x', tags: ['robotics', 'android'], pipeline_tag })).domain;
        expect(domainOf('object-detection')).not.toBe('Decision');
        expect(domainOf('robotics')).toBe('Decision');
    });
});

describe('mapTorchHubPage', () => {
    const page = '---\nlayout: hub_detail\ntitle: Tacotron 2\nsummary: Generates mel spectrograms from text\nauthor: NVIDIA\ntags: [audio]\ngithub-link: https://github.com/NVIDIA/DeepLearningExamples\n---\n# Text';

    it('maps a model page, with the shared code repository as a link only', () => {
        const model = mapTorchHubPage('nvidia_tacotron2.md', page)!;
        expect(model).toMatchObject({ name: 'Tacotron 2', provider: 'NVIDIA', domain: 'TTS', repo: null, url: 'https://pytorch.org/hub/nvidia_tacotron2/' });
        expect(model.links).toEqual([{ label: 'Code', url: 'https://github.com/NVIDIA/DeepLearningExamples' }]);
    });

    it('skips files that are not model pages', () => {
        expect(mapTorchHubPage('README.md', '# PyTorch Hub')).toBeNull();
    });
});

describe('mapReplicateModel', () => {
    it('keeps runs apart from downloads', () => {
        const model = mapReplicateModel({ owner: 'acme', name: 'flux-dev', run_count: 12, github_url: 'https://github.com/acme/flux' });
        expect(model).toMatchObject({ id: 'replicate:acme/flux-dev', domain: 'ImageGen', downloads: null, repo: null, analytics: { runs: 12 }, url: 'https://replicate.com/acme/flux-dev' });
    });
});
