/**
 * Awesome MCP Servers fetcher.
 *
 * Source: the README of github.com/punkpeye/awesome-mcp-servers (public).
 * Each server is one markdown bullet under a `### Category` heading:
 *
 *   - [owner/repo](https://github.com/owner/repo) [badge] 🐍 ☁️ - Description.
 *
 * Only bullets after "## Server Implementations" count, and only ones that link
 * a GitHub repository, so ids line up with the other sources.
 * The legend emojis become tags (language, official, cloud, local).
 */

import { MCPServer } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceText } from '../../utils/source-http';
import { gitHubServerId } from './_shared';

export const AWESOME_MCP_README_URL = 'https://raw.githubusercontent.com/punkpeye/awesome-mcp-servers/main/README.md';
const SECTION_START = /^##\s+Server Implementations/i;
const BULLET = /^\s*[-*]\s+\[([^\]]+)\]\((https:\/\/github\.com\/[\w.-]+\/[\w.-]+)[^)]*\)\s*(.*)$/;
const BADGE = /\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g;

const LEGEND: Array<[string, string]> = [
    ['🎖', 'official'], ['🐍', 'python'], ['📇', 'typescript'], ['🏎', 'go'], ['🦀', 'rust'],
    ['#️⃣', 'csharp'], ['☕', 'java'], ['🌊', 'c-cpp'], ['💎', 'ruby'], ['☁', 'cloud'], ['🏠', 'local'],
    ['📟', 'embedded'],
];

/** "### 🔗 <a name="aggregators"></a>Aggregators" -> "Aggregators" */
function categoryFromHeading(line: string): string {
    return line
        .replace(/^#+\s*/, '')
        .replace(/<a[^>]*>\s*<\/a>/g, '')
        .replace(/^[^\p{L}\p{N}]+/u, '')
        .trim();
}

/** Parse the README into MCP servers. Pure. */
export function parseAwesomeMCPReadme(markdown: string): MCPServer[] {
    const servers = new Map<string, MCPServer>();
    let inSection = false;
    let category = '';

    for (const line of markdown.split(/\r?\n/)) {
        if (line.startsWith('## ')) {
            inSection = SECTION_START.test(line);
            continue;
        }
        if (!inSection) continue;
        if (line.startsWith('### ')) {
            category = categoryFromHeading(line);
            continue;
        }

        const m = line.match(BULLET);
        if (!m) continue;
        const [, label, repoUrl, tail] = m;
        const id = gitHubServerId(repoUrl);
        if (!id || servers.has(id)) continue;

        const rest = tail.replace(BADGE, '').trim();
        const dash = rest.search(/\s[-–]\s/);
        const flags = dash === -1 ? rest : rest.slice(0, dash);
        const description = dash === -1 ? '' : rest.slice(dash).replace(/^\s[-–]\s/, '').trim();

        const tags = LEGEND.filter(([emoji]) => flags.includes(emoji)).map(([, tag]) => tag);
        if (category) tags.unshift(category.toLowerCase());

        servers.set(id, {
            id,
            name: label.includes('/') ? label.split('/').pop() || label : label,
            description: description || null,
            version: null,
            repository: { url: repoUrl, source: 'github' },
            websiteUrl: null,
            packages: undefined,
            remotes: undefined,
            capabilities: undefined,
            source: 'awesome-mcp',
            publishedAt: null,
            updatedAt: null,
            namespaceVerified: false,
            imageVerified: false,
            directoryVerified: false,
            license: UNKNOWN_LICENSE,
            tags,
            downloads: null,
            isFavorite: false,
            editedFields: [],
            _meta: { 'awesome-mcp': { category, official: tags.includes('official') } },
        });
    }

    return Array.from(servers.values());
}

export interface AwesomeMCPFetchOptions {
    abortSignal?: AbortSignal;
}

export async function fetchMCPServersFromAwesomeList(options: AwesomeMCPFetchOptions = {}): Promise<MCPServer[]> {
    const markdown = await fetchSourceText(AWESOME_MCP_README_URL, { signal: options.abortSignal });
    const servers = parseAwesomeMCPReadme(markdown);
    if (!servers.length) throw new Error('The Awesome MCP Servers list has a new layout, so no servers could be read from it.');
    return servers;
}
