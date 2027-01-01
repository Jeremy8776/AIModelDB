/**
 * The "Links to sources" list of a model: every source once, as a link to the
 * model's page there when the record has one. `huggingFaceRepoId` reads the
 * same pages to find the model's repository on Hugging Face.
 *
 * Invariants:
 * - A source is never named twice, and never linked to another source's page.
 *   The page's address decides, because a merged record's stored labels can be wrong.
 * - A source without a page is still listed, with a null url.
 * - Pages that belong to no source (code, documentation) follow under their own name.
 */
import { safeText } from '../i18n/safeText';
import { primarySource } from './agentSource';
import { isHttpUrl } from './external-links';
import { knownIds } from './recordIds';
import { parseSources } from './sourceHelpers';

export interface SourceLink {
    label: string;
    url: string | null;
}

interface LinkedModel {
    links?: { label: string; url: string }[];
    url?: string | null;
    repo?: string | null;
    source?: string | null;
}

/** Where each source keeps its model pages, without the protocol and "www.". */
const SOURCE_PAGES: Record<string, string[]> = {
    'huggingface': ['huggingface.co', 'hf.co'],
    'openrouter': ['openrouter.ai'],
    'models.dev': ['models.dev'],
    'artificialanalysis': ['artificialanalysis.ai'],
    'github': ['github.com'],
    'civitai': ['civitai.com'],
    'civitasbay': ['civitasbay.org'],
    'ollama library': ['ollama.com'],
    'azure ai foundry': ['ai.azure.com'],
    'openmodeldb': ['openmodeldb.info'],
    'onnx model zoo': ['github.com/onnx/models'],
    'kaggle': ['kaggle.com/models'],
    'pytorch hub': ['pytorch.org/hub'],
    'replicate': ['replicate.com'],
    'google gemini api': ['ai.google.dev'],
    'anthropic': ['platform.claude.com'],
    'cohere': ['docs.cohere.com'],
    'mistral ai': ['docs.mistral.ai'],
};

/** The merge stores every repository link under this fixed label. */
const REPOSITORY = 'Repository';

const address = (url: string): string => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');
const pageKey = (url: string): string => address(url).toLowerCase();
const isUnder = (url: string, places: string[]): boolean =>
    places.some(place => pageKey(url) === place || pageKey(url).startsWith(`${place}/`));

/** Every page the record knows, once. The record's own page and repository come first. */
function collectPages(model: LinkedModel): { label: string; url: string }[] {
    const stored = new Map((model.links || []).map(link => [pageKey(link.url), link.label]));
    const pages = new Map<string, { label: string; url: string }>();
    const add = (url: string | null | undefined, label: string) => {
        if (!url || !isHttpUrl(url) || pages.has(pageKey(url))) return;
        pages.set(pageKey(url), { url, label: stored.get(pageKey(url)) || label });
    };
    add(model.url, primarySource(model.source));
    add(model.repo, REPOSITORY);
    (model.links || []).forEach(link => add(link.url, link.label));
    return [...pages.values()];
}

/** "owner/name", the form of every current Hugging Face repository id. */
const HUB_REPO_ID = /^\w[\w.-]*\/\w[\w.-]*$/;
/** First path parts at huggingface.co that are not the owner of a model. */
const HUB_SECTIONS = new Set(['api', 'blog', 'collections', 'datasets', 'docs', 'learn', 'organizations', 'papers', 'posts', 'spaces', 'tasks']);

/**
 * The model's repository id on Hugging Face, or null when the record names none.
 * The id of a merged record can come from another source ("openrouter:vendor/model"),
 * so the pages decide first. Only then an id counts, and only one that looks like a repository.
 */
export function huggingFaceRepoId(model: LinkedModel & { id: string; mergedIds?: string[] }): string | null {
    const ids = knownIds(model);
    for (const { url } of collectPages(model)) {
        if (!isUnder(url, SOURCE_PAGES.huggingface)) continue;
        const [owner, name] = address(url).split(/[?#]/)[0].split('/').slice(1);
        if (!owner || HUB_SECTIONS.has(owner.toLowerCase())) continue;
        // Old repositories such as "gpt2" have no owner. Their id tells them from a profile page.
        if (!name && ids.includes(owner)) return owner;
        if (HUB_REPO_ID.test(`${owner}/${name ?? ''}`)) return `${owner}/${name}`;
    }
    return ids.find(id => HUB_REPO_ID.test(id)) ?? null;
}

export function resolveSourceLinks(model: LinkedModel): SourceLink[] {
    const sources = parseSources(model.source);
    const names = new Set(sources.map(source => source.toLowerCase()));
    const listedPlaces = sources.flatMap(source => SOURCE_PAGES[source.toLowerCase()] ?? []);
    const isListedPage = (url: string) => isUnder(url, listedPlaces);
    const left = collectPages(model);

    const sourceLinks = sources.map((source): SourceLink => {
        const name = source.toLowerCase();
        const places = SOURCE_PAGES[name];
        // A source with no known address (an import, a custom one) goes by its label,
        // but never takes the page of another source on the list.
        const at = left.findIndex(page => (places
            ? isUnder(page.url, places)
            : page.label.toLowerCase() === name && !isListedPage(page.url)));
        return { label: source, url: at < 0 ? null : left.splice(at, 1)[0].url };
    });

    const otherLinks = left.map(({ label, url }): SourceLink => {
        const ownLabel = label && label !== REPOSITORY && !names.has(label.toLowerCase());
        if (ownLabel) return { label, url };
        // A second page at a listed source, such as another repository: its path tells them apart.
        if (isListedPage(url)) {
            return { label: address(url).split('/').slice(1).join('/') || address(url), url };
        }
        if (isUnder(url, SOURCE_PAGES.huggingface)) return { label: 'Hugging Face', url };
        return { label: label === REPOSITORY ? safeText('mcpDetail.repository', 'Repository') : address(url).split('/')[0], url };
    });

    return [...sourceLinks, ...otherLinks];
}
