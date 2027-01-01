/**
 * Facts about the sources that show a row, or a value, is not what it looks like.
 *
 * The fetchers use them to leave such rows out, and storedModelRepair.ts uses the same rules
 * for what older versions stored. Keep both on these functions: a rule in one place only would
 * let a row come back at the next sync, or remove one that the sync just added.
 */
import type { Domain, Model } from '../types';
import { cleanId } from './format';
import { knownIds } from './recordIds';

/** On every Kaggle row from an organisation account. */
export const KAGGLE_ORGANIZATION_TAG = 'kaggle:organization';

/** Kaggle has no account type, but it keeps the pictures of organisations in a folder of their own. */
export const isKaggleOrganizationImage = (url?: string | null): boolean => !!url && url.includes('/kaggle-organizations/');

/** The organisations among the 550 most downloaded models on 01/01/2027, for rows stored before the tag. */
const KAGGLE_ORGANIZATIONS = new Set([
    'allenai', 'cohereforai', 'deepmind', 'deepseek', 'deepseek-ai', 'google', 'intel', 'kaggle', 'keras', 'kerashub',
    'mediapipe', 'metaresearch', 'microsoft', 'mistral-ai', 'nace-ai', 'openpeer-ai', 'qwen-lm', 'simplescaling',
    'stabilityai', 'stepfun', 'tensorflow', 'timm', 'ultralytics',
]);

/** A Kaggle row that someone uploaded from a personal account. Mostly copies and course work. */
export function isKaggleUpload(model: Model): boolean {
    const owner = model.id.match(/^kaggle:([^/]+)\//)?.[1];
    return !!owner && !KAGGLE_ORGANIZATIONS.has(owner.toLowerCase()) && !model.tags?.includes(KAGGLE_ORGANIZATION_TAG);
}

/** "openrouter:~anthropic/claude-opus-latest" points at another model in the same list. */
export const isOpenRouterAlias = (id: string): boolean => /^(openrouter:)?~/.test(id);

/**
 * A repository that the old GitHub source stored: its id is the cleaned repository name, and both
 * addresses are that repository. The source name alone proves nothing, because an import keeps the
 * source column of the user's own file.
 */
export function isOldGitHubRow(model: Model): boolean {
    const repository = model.url?.match(/^https:\/\/github\.com\/[^/]+\/([^/]+)$/)?.[1];
    return !!repository && model.repo === model.url && model.name === repository && model.id === cleanId(repository);
}

/** A row that the old CivitasBay source stored. An import without ids gives "CivitasBay-<name>". */
export const isOldCivitasBayRow = (model: Model): boolean => model.id.startsWith('civitasbay-');

/**
 * Hugging Face started to record creation dates on 02/03/2022 and gave that day to every older
 * repository. So for BERT and GPT-2 it is not a release date.
 */
export const isHubStartDate = (date?: string | null): boolean => !!date && date.startsWith('2022-03-02');

/** Image and video models. Hosts give them the limit of their text input, which is not a context window. */
const NO_CONTEXT = new Set<Domain>(['ImageGen', 'VideoGen', 'Upscaler']);
export const hasNoContext = (domain: Domain): boolean => NO_CONTEXT.has(domain);

/** The library name on an Ollama row, or null for other rows. */
export const ollamaLibraryName = (model: Model): string | null =>
    knownIds(model).find(id => id.startsWith('ollama-'))?.slice('ollama-'.length) ?? null;
