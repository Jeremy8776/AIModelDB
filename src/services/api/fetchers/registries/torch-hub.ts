/**
 * PyTorch Hub fetcher.
 *
 * Source: the Markdown pages in github.com/pytorch/hub, one per model, with the facts in
 * front matter (title, summary, author, tags, github-link). One contents call lists them and
 * each page is then read from raw.githubusercontent.com, which has no hourly limit.
 *
 * Several models share one code repository, so `repo` stays empty and the link goes in `links`:
 * the merge treats an equal `repo` as the same model.
 */

import { Model } from '../../../../types';
import { Fetcher, SyncOptions, SyncResult } from '../../../sync/SyncTypes';
import { determineDomain, isVisionOnly } from '../../utils/domain-utils';
import { frontMatterList, readFrontMatter } from '../../utils/front-matter';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson, fetchSourceText } from '../../utils/source-http';
import { requireList, toSyncResult, trackParts } from '../../utils/source-result';
import { gitHubApiUrl, gitHubHeaders } from '../mcp/_shared';
import { namespacedId } from '../providers/_shared';

const SOURCE = 'PyTorch Hub';
const SOURCE_KEY = 'torch-hub';
const RAW_BASE = 'https://raw.githubusercontent.com/pytorch/hub/master/';
const BATCH = 8;

function torchDomain(tags: string[], text: string): Model['domain'] {
    if (/text-to-speech|speech synthesis|mel spectrogram|vocoder/i.test(text)) return 'TTS';
    if (/speech[- ]to[- ]text|speech recognition/i.test(text)) return 'ASR';
    if (tags.includes('nlp')) return 'LLM';
    if (tags.includes('audio')) return 'Audio';
    if (tags.includes('generative')) return 'ImageGen';
    return isVisionOnly(text, tags) ? 'Classifier' : determineDomain(tags);
}

/** Map one hub page to a Model. Null when the file is not a model page. Pure. */
export function mapTorchHubPage(fileName: string, markdown: string): Model | null {
    const fields = readFrontMatter(markdown);
    if (fields.layout !== 'hub_detail' || !fields.title) return null;
    const slug = fileName.replace(/\.md$/i, '');
    const tags = frontMatterList(fields.tags).map(tag => tag.toLowerCase());
    const code = fields['github-link'];

    return {
        id: namespacedId(SOURCE_KEY, slug.toLowerCase()),
        name: fields.title,
        description: fields.summary || null,
        provider: fields.author || 'PyTorch',
        domain: torchDomain(tags, `${fields.title} ${fields.summary || ''}`),
        source: SOURCE,
        url: `https://pytorch.org/hub/${slug}/`,
        repo: null,
        links: code && /^https:\/\//.test(code) ? [{ label: 'Code', url: code }] : undefined,
        license: UNKNOWN_LICENSE,
        pricing: [],
        updated_at: null,
        release_date: null,
        tags: ['pytorch', ...tags],
        parameters: null,
        context_window: null,
        indemnity: 'None',
        data_provenance: 'Open Source',
        usage_restrictions: [],
        hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
        downloads: null,
    };
}

export const torchHubFetcher: Fetcher = {
    id: SOURCE_KEY,
    name: SOURCE,
    isEnabled: (options: SyncOptions) => options.dataSources?.[SOURCE_KEY] === true,
    async fetch(options, callbacks): Promise<SyncResult> {
        const signal = callbacks?.abortSignal;
        const listing = await fetchSourceJson<unknown>(
            gitHubApiUrl('/repos/pytorch/hub/contents'), { headers: gitHubHeaders(options.gitHubToken), signal });
        const files = requireList<{ name: string; type: string }>(listing, 'GitHub')
            .filter(file => file?.type === 'file' && /\.md$/i.test(file.name));

        const parts = trackParts();
        const models: Model[] = [];
        for (let i = 0; i < files.length; i += BATCH) {
            const pages = await Promise.all(files.slice(i, i + BATCH).map(async ({ name }) => {
                const text = await parts.attempt(() => fetchSourceText(RAW_BASE + encodeURIComponent(name), { signal }));
                return text ? mapTorchHubPage(name, text) : null;
            }));
            models.push(...pages.filter((model): model is Model => model !== null));
        }
        return toSyncResult(models, parts.finish(models.length));
    },
};
