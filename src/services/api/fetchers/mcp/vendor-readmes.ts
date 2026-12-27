/**
 * MCP servers that Cloudflare and Microsoft list in the README of their own repository.
 *
 * - cloudflare/mcp-server-cloudflare: a table | [**Name**](link) | description | `server URL` |.
 * - microsoft/mcp: a `###` heading per server, then `- **REPOSITORY**: [..](url)`,
 *   `- **DESCRIPTION**: ..`, `- **CATEGORY**: ..` and `- **TYPE**: \`Local\`` or
 *   `- **TYPE**: \`REMOTE\` - \`https://..\``.
 *
 * A README can be rewritten at any time. A parse that finds nothing throws, so that the sync
 * names the source instead of passing an empty list as "no servers".
 */

import { MCPServer } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceText } from '../../utils/source-http';
import { gitHubOwnerRepo } from './_shared';

const RAW = 'https://raw.githubusercontent.com';
export const CLOUDFLARE_README_URL = `${RAW}/cloudflare/mcp-server-cloudflare/main/README.md`;
export const MICROSOFT_README_URL = `${RAW}/microsoft/mcp/main/README.md`;
const CLOUDFLARE_REPO = 'https://github.com/cloudflare/mcp-server-cloudflare';

const slugOf = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Is it a tag of HTML? A name with "-" or "_" ("workspace-id") never is, and is a placeholder here. */
const isHtmlTag = (name: string): boolean =>
    /^[a-z][a-z0-9]*$/i.test(name) && !(document.createElement(name) instanceof HTMLUnknownElement);

/** Tags of HTML that are also likely names for a value, such as "<title>". */
const VALUE_WORDS = /^(address|area|base|button|code|data|form|input|label|link|map|menu|meta|object|option|output|param|section|select|source|summary|table|time|title|video|audio)$/i;

/**
 * "<GITHUB_TOKEN>" and "<owner/repo>" are text for the reader, but a parser takes them for tags
 * and drops them. Closing tags, comments and anything with an attribute stay for the parser.
 * A web address in angle brackets is a Markdown link, and keeps only the address.
 */
const keepPlaceholders = (markdown: string): string => markdown.replace(/<([^<>]+)>/g, (chunk, body: string) => {
    if (/^https?:\/\/\S+$/i.test(body)) return body;
    if (/^[/!?]/.test(body) || /\s[\w:-]+\s*=/.test(body)) return chunk;
    const name = body.match(/^[A-Za-z][\w-]*(?=\s*\/?$)/)?.[0];
    const isValue = !!name && VALUE_WORDS.test(name) && !markdown.toLowerCase().includes(`</${name.toLowerCase()}`);
    return name && isHtmlTag(name) && !isValue ? chunk : `&lt;${body}&gt;`;
});

/**
 * Markdown and inline HTML to plain text. Emoji in front of a heading go too.
 * DOMParser removes the tags, because a pattern can leave a new tag behind ("<scr<b>ipt>").
 * It does not run scripts or load images.
 */
const plainText = (markdown: string): string => (new DOMParser().parseFromString(keepPlaceholders(markdown), 'text/html').body.textContent || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`]/g, '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/\s+/g, ' ')
    .trim();

interface VendorServer {
    vendor: 'cloudflare' | 'microsoft';
    name: string;
    description: string | null;
    repo: string | null;
    page: string;
    remoteUrl: string | null;
    category?: string;
}

function toServer({ vendor, name, description, repo, page, remoteUrl, category }: VendorServer): MCPServer {
    return {
        // The vendor's list is the namespace: several of these servers share one repository.
        id: `com.${vendor}.mcp/${slugOf(name)}`,
        name,
        description,
        version: null,
        repository: repo ? { url: repo, source: 'github' } : null,
        websiteUrl: page,
        packages: undefined,
        remotes: remoteUrl ? [{ type: remoteUrl.endsWith('/sse') ? 'sse' : 'streamable-http', url: remoteUrl }] : undefined,
        capabilities: undefined,
        source: vendor,
        publishedAt: null,
        updatedAt: null,
        namespaceVerified: false,
        imageVerified: false,
        directoryVerified: true,
        license: UNKNOWN_LICENSE,
        tags: ['official', vendor, ...(remoteUrl ? ['remote'] : []), ...(category ? [category] : [])],
        downloads: null,
        isFavorite: false,
        editedFields: [],
        _meta: { [vendor]: { page } },
    };
}

export function parseCloudflareReadme(markdown: string): MCPServer[] {
    return markdown.split(/\r?\n/).flatMap(line => {
        const row = line.match(/^\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|\s*(.*?)\s*\|\s*`(https:\/\/[^`]+)`\s*\|/);
        if (!row) return [];
        const [, label, link, description, remoteUrl] = row;
        const name = plainText(label).replace(/\s*\(recommended\)$/i, '');
        return [toServer({
            vendor: 'cloudflare',
            name: /^cloudflare/i.test(name) ? name : `Cloudflare ${name}`,
            description: plainText(description) || null,
            repo: link.startsWith('https://github.com/') ? link : CLOUDFLARE_REPO,
            page: link.startsWith('/') ? `${CLOUDFLARE_REPO}/tree/main${link}` : link,
            remoteUrl,
        })];
    });
}

export function parseMicrosoftReadme(markdown: string): MCPServer[] {
    const servers = new Map<string, MCPServer>();
    for (const section of markdown.split(/^### /m).slice(1)) {
        const [heading, ...rest] = section.split(/\r?\n/);
        const field = (label: string): string => rest.find(line => line.startsWith(`- **${label}**:`))?.slice(label.length + 7).trim() ?? '';
        const name = plainText(heading);
        const description = plainText(field('DESCRIPTION'));
        const type = field('TYPE');
        if (!name || !description || !type) continue;
        const link = field('REPOSITORY').match(/\]\((https:\/\/[^)]+)\)/)?.[1];
        const parsed = gitHubOwnerRepo(link);
        const server = toServer({
            vendor: 'microsoft',
            name,
            description,
            repo: parsed ? `https://github.com/${parsed.owner}/${parsed.repo}` : null,
            page: link || 'https://github.com/microsoft/mcp',
            remoteUrl: type.match(/`(https:\/\/[^`<>{}]+)`/)?.[1] ?? null,
            category: slugOf(field('CATEGORY')) || undefined,
        });
        if (!servers.has(server.id)) servers.set(server.id, server);
    }
    return Array.from(servers.values());
}

async function fetchReadme(url: string, parse: (markdown: string) => MCPServer[], label: string, signal?: AbortSignal): Promise<MCPServer[]> {
    const servers = parse(await fetchSourceText(url, { signal }));
    if (servers.length === 0) throw new Error(`${label} changed the layout of its server list, so nothing could be read.`);
    return servers;
}

export const fetchCloudflareMCPServers = (options: { abortSignal?: AbortSignal } = {}): Promise<MCPServer[]> =>
    fetchReadme(CLOUDFLARE_README_URL, parseCloudflareReadme, 'Cloudflare', options.abortSignal);

export const fetchMicrosoftMCPServers = (options: { abortSignal?: AbortSignal } = {}): Promise<MCPServer[]> =>
    fetchReadme(MICROSOFT_README_URL, parseMicrosoftReadme, 'Microsoft', options.abortSignal);
