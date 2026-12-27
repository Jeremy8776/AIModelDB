/**
 * Decides whether an incoming MCP server is one the list already holds.
 *
 * `matchMCPIndex` is the rule book, written as a plain scan; `MCPMatchIndex`
 * gives the same answers from hash lookups. The two must always agree: see
 * entityMerge.index.test.ts. Both send repository candidates to `pickRepoMatch`.
 *
 * Order of the rules, first hit wins:
 *  1. the same id (ids are compared without case);
 *  2. an id that was merged into the stored record earlier (see recordIds.ts);
 *  3. the same repository, when something else agrees too. One repository can
 *     hold many servers (awslabs/mcp, modelcontextprotocol/servers), so the URL
 *     alone proves nothing;
 *  4. a shared package.
 */
import type { MCPServer } from '../types';
import { realSources } from './agentSource';
import { addToBucket, setFirst } from './modelMatch';
import { isAnotherRecordOfSameSource, knownIds } from './recordIds';
import { normalizePackageId, normalizeRepoUrl } from './sourceHelpers';

function mcpPackageKeys(server: MCPServer): string[] {
    return (server.packages || [])
        .map(pkg => {
            const id = normalizePackageId(pkg.identifier);
            if (!id) return '';
            return `${(pkg.registryType || 'other').toLowerCase()}|${id}`;
        })
        .filter(Boolean);
}

/**
 * Registries where the publisher types the repository URL themselves, so the
 * URL is a claim, not a fact. Anyone can publish a package that points at a
 * popular server's repository.
 */
const SELF_DECLARED_MCP_SOURCES = new Set(['crates', 'pypi', 'npm']);

export function mcpSources(server: MCPServer): string[] {
    return (server.source || '').split(',').map(s => s.trim()).filter(Boolean);
}

/** True when every source of the record is a self-declared package registry. */
export function isSelfDeclaredMCP(server: MCPServer): boolean {
    const sources = mcpSources(server);
    return sources.length > 0 && sources.every(s => SELF_DECLARED_MCP_SOURCES.has(s));
}

const mcpIds = (server: MCPServer): string[] => knownIds(server).map(id => id.toLowerCase());
const repoOf = (server: MCPServer): string => normalizeRepoUrl(server.repository?.url);

/** The folder inside the repository, which the official registry gives for monorepos. */
function subfolderOf(server: MCPServer): string {
    const meta = server._meta?.['mcp-registry'] as { subfolder?: unknown } | undefined;
    return typeof meta?.subfolder === 'string' ? meta.subfolder.trim().toLowerCase().replace(/^[./]+|\/+$/g, '') : '';
}

// Words nearly every server name has.
const GENERIC_NAME_WORDS = new Set(['mcp', 'server', 'servers', 'the']);

/**
 * The telling words of a name: "@acme/weather-mcp-server" and "Weather" both
 * give {weather}. The owner is dropped too, because every server in the
 * repository shares it, unless nothing else is left.
 */
function nameWords(name: string, owner: string): string[] {
    const words = (name.split('/').pop() ?? '').toLowerCase().split(/[^a-z0-9]+/)
        .filter(word => word && !GENERIC_NAME_WORDS.has(word));
    const distinct = Array.from(new Set(words)).sort();
    const withoutOwner = distinct.filter(word => word !== owner);
    return withoutOwner.length > 0 ? withoutOwner : distinct;
}

function nameWordSets(server: MCPServer, owner: string): string[][] {
    return [server.name ?? '', server.id ?? ''].map(name => nameWords(name, owner)).filter(words => words.length > 0);
}

/** True when the record stands for the repository itself, not for one server in it. */
const isRepoRecord = (server: MCPServer, repo: string): boolean =>
    repo.startsWith('github.com/') && mcpIds(server).includes(`io.github.${repo.slice('github.com/'.length)}`);

/**
 * How strongly two records with the same repository belong together.
 *  - 'yes': they share a package, or their names say the same.
 *  - 'maybe': one is the repository's own record and its name is part of the
 *    other's name. Good enough only when no other server competes for it.
 */
function repoAgreement(existing: MCPServer, incoming: MCPServer, repo: string): 'yes' | 'maybe' | 'no' {
    const existingPackages = new Set(mcpPackageKeys(existing));
    const incomingPackages = mcpPackageKeys(incoming);
    if (incomingPackages.some(key => existingPackages.has(key))) return 'yes';
    // Between a self-declared record and a curated one only a package counts: that is the
    // curated record naming the package, which a squatter cannot fake.
    if (isSelfDeclaredMCP(existing) !== isSelfDeclaredMCP(incoming)) return 'no';
    // An agent's record is checked by name in agentEntityWrites, which asks the agent when names differ.
    if (realSources(incoming.source).length === 0) return 'yes';
    if (isAnotherRecordOfSameSource(existing, incoming, mcpSources)) return 'no';

    const [folderA, folderB] = [subfolderOf(existing), subfolderOf(incoming)];
    if (folderA && folderB) return folderA === folderB ? 'yes' : 'no';

    const owner = repo.split('/')[1] ?? '';
    const existingNames = nameWordSets(existing, owner);
    const incomingNames = nameWordSets(incoming, owner);
    if (existingNames.some(a => incomingNames.some(b => a.join(' ') === b.join(' ')))) return 'yes';

    if (existingPackages.size > 0 && incomingPackages.length > 0) return 'no';
    if (!isRepoRecord(existing, repo) && !isRepoRecord(incoming, repo)) return 'no';
    const isPart = (part: string[], whole: string[]) => part.every(word => whole.includes(word));
    return existingNames.some(a => incomingNames.some(b => isPart(a, b) || isPart(b, a))) ? 'maybe' : 'no';
}

/** `candidates` are ascending positions of the records that have the incoming record's repository. */
function pickRepoMatch(arr: MCPServer[], candidates: number[], incoming: MCPServer, repo: string): number {
    const possible: number[] = [];
    for (const index of candidates) {
        const agreement = repoAgreement(arr[index], incoming, repo);
        if (agreement === 'yes') return index;
        if (agreement === 'maybe') possible.push(index);
    }
    return possible.length === 1 ? possible[0] : -1;
}

export function matchMCPIndex(arr: MCPServer[], incoming: MCPServer): number {
    const incomingIds = mcpIds(incoming);
    if (incoming.id) {
        const idMatch = arr.findIndex(existing => existing.id?.toLowerCase() === incomingIds[0]);
        if (idMatch !== -1) return idMatch;
    }
    if (incomingIds.length > 0) {
        const mergedMatch = arr.findIndex(existing => mcpIds(existing).some(id => incomingIds.includes(id)));
        if (mergedMatch !== -1) return mergedMatch;
    }

    const incomingRepo = repoOf(incoming);
    if (incomingRepo) {
        const candidates = arr.flatMap((existing, index) => (repoOf(existing) === incomingRepo ? [index] : []));
        const repoMatch = pickRepoMatch(arr, candidates, incoming, incomingRepo);
        if (repoMatch !== -1) return repoMatch;
    }

    const incomingPackageKeys = mcpPackageKeys(incoming);
    if (incomingPackageKeys.length > 0) {
        const packageSet = new Set(incomingPackageKeys);
        const packageMatch = arr.findIndex(existing => mcpPackageKeys(existing).some(key => packageSet.has(key)));
        if (packageMatch !== -1) return packageMatch;
    }

    return -1;
}

/**
 * Hash lookups equivalent to `matchMCPIndex`, so merging M servers into N is
 * O(N + M) instead of O(N*M).
 *
 * Invariant: a merge never clears an id, a repository or a package of the stored
 * record, so an entry stays valid. Call `add` again after a merge to register
 * what it filled in.
 */
export class MCPMatchIndex {
    private byId = new Map<string, number>();
    private byKnownId = new Map<string, number>();
    private byRepo = new Map<string, number[]>();
    private byPackage = new Map<string, number>();

    constructor(servers: MCPServer[]) {
        servers.forEach((server, index) => this.add(server, index));
    }

    add(server: MCPServer, index: number) {
        setFirst(this.byId, server.id?.toLowerCase(), index);
        mcpIds(server).forEach(id => setFirst(this.byKnownId, id, index));
        addToBucket(this.byRepo, repoOf(server), index);
        mcpPackageKeys(server).forEach(key => setFirst(this.byPackage, key, index));
    }

    find(base: MCPServer[], incoming: MCPServer): number {
        const idHit = incoming.id ? this.byId.get(incoming.id.toLowerCase()) : undefined;
        if (idHit !== undefined) return idHit;
        const mergedHit = MCPMatchIndex.first(this.byKnownId, mcpIds(incoming));
        if (mergedHit !== -1) return mergedHit;

        const incomingRepo = repoOf(incoming);
        if (incomingRepo) {
            const hit = pickRepoMatch(base, this.byRepo.get(incomingRepo) ?? [], incoming, incomingRepo);
            if (hit !== -1) return hit;
        }
        return MCPMatchIndex.first(this.byPackage, mcpPackageKeys(incoming));
    }

    /** The smallest position any of the keys leads to, or -1. */
    private static first(map: Map<string, number>, keys: string[]): number {
        const hits = keys.map(key => map.get(key)).filter((index): index is number => index !== undefined);
        return hits.length > 0 ? Math.min(...hits) : -1;
    }
}
