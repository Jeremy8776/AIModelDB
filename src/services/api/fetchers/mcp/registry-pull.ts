/**
 * Reads the official MCP registry (registry.modelcontextprotocol.io): for a sync, and for a live search.
 *
 * The registry holds more than 110,000 servers in name order, so reading "the first 10,000" gave only
 * names from "ac." to "ch.". A sync reads instead:
 *  1. on a full pull, every entry of the main vendors;
 *  2. what changed since the last complete pull, and in the last days on a first one. Servers already in the list are brought up to date, also
 *     those that another source lists with the same repository. New ones are limited in number, and for
 *     each publisher, because some accounts publish thousands of near-identical entries.
 * Everything else is found with the live search.
 *
 * Invariant: `complete` is only true when the last page of changes was read. Otherwise the sync
 * cursor must stay where it is, or the rest is never fetched.
 */
import type { MCPServer } from '../../../../types';
import { isDeprecated, isInstallable, registryUpdatedAt } from '../../../../utils/mcpStatus';
import { dateValue } from '../../../../utils/compare';
import { compileSearch, sortByMatch } from '../../../../utils/searchMatch';
import { parseSearch } from '../../../../utils/searchQuery';
import { normalizeRepoUrl, parseSources } from '../../../../utils/sourceHelpers';
import { isMainVendor, MAIN_VENDORS, publisherOf } from '../../../sources/mainVendors';
import { fetchSourceJson, withRateLimitRetry } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';
import { mapRegistryEntryToMCPServer, RawRegistryEntry } from './official-registry';

const REGISTRY_BASE = 'https://registry.modelcontextprotocol.io';
const DAY_MS = 24 * 60 * 60 * 1000;
// For new servers on a first or full pull. Three days are about 80 requests and 50 seconds.
const RECENT_DAYS = 3;
/** Against an endless list only: the whole registry is about 1,100 pages, and a gap is never more than that. */
const MAX_PAGES = 3_000;
const MAX_NEW = 1_000;
const MAX_PER_PUBLISHER = 5;
const VENDORS_AT_ONCE = 4;
/** The registry finds nothing useful for fewer letters. */
export const MIN_SEARCH_LENGTH = 3;

interface RegistryResponse {
    servers?: unknown;
    metadata?: { nextCursor?: string };
}

interface RegistryPage {
    servers: MCPServer[];
    /** Ids of entries that the registry deleted. */
    deleted: string[];
    next?: string;
}

async function readPage(query: Record<string, string>, signal?: AbortSignal): Promise<RegistryPage> {
    // Without `version=latest` the list holds one record per published version.
    const params = new URLSearchParams({ limit: '100', version: 'latest', ...query });
    const data = await withRateLimitRetry(
        () => fetchSourceJson<RegistryResponse>(`${REGISTRY_BASE}/v0/servers?${params}`, { signal }), signal);
    const rows = requireList<RawRegistryEntry>(data?.servers, 'The MCP registry');
    const isDeleted = (row: RawRegistryEntry) => row._meta?.['io.modelcontextprotocol.registry/official']?.status === 'deleted';
    return {
        servers: rows.filter(row => !isDeleted(row)).map(mapRegistryEntryToMCPServer),
        deleted: rows.filter(isDeleted).map(row => row.server.name),
        next: data.metadata?.nextCursor || undefined,
    };
}

export interface PullOptions {
    /** The list as it is now: decides which changes are updates and which are new servers. */
    stored: MCPServer[];
    /** ISO date of the last pull. Without it this is a full pull, which also reads the main vendors. */
    updatedSince?: string;
    /** ISO date of the last pull, also on a full one. Changes to stored servers are read from there. */
    lastPull?: string;
    onPage?: (servers: MCPServer[], requests: number) => void;
    abortSignal?: AbortSignal;
}

export interface PullResult {
    complete: boolean;
    /** Ids that the registry deleted. */
    deleted: string[];
    warnings: string[];
}

async function readVendors(emit: (servers: MCPServer[]) => void, signal?: AbortSignal): Promise<string[]> {
    const waiting = [...MAIN_VENDORS];
    const failed: string[] = [];
    await Promise.all(Array.from({ length: VENDORS_AT_ONCE }, async () => {
        for (let vendor = waiting.shift(); vendor && !signal?.aborted; vendor = waiting.shift()) {
            try {
                const { servers } = await readPage({ search: `${vendor}/` }, signal);
                // The search finds the text anywhere in a name.
                emit(servers.filter(server => isMainVendor(server.id)));
            } catch {
                failed.push(vendor);
            }
        }
    }));
    return failed;
}

/** Of the new servers, the newest ones that can be installed, a few for each publisher. */
function pickNew(candidates: MCPServer[], stored: MCPServer[]): MCPServer[] {
    const perPublisher = new Map<string, number>();
    const count = (id: string) => {
        const next = (perPublisher.get(publisherOf(id)) ?? 0) + 1;
        perPublisher.set(publisherOf(id), next);
        return next;
    };
    stored.forEach(server => count(server.id));
    return candidates
        .filter(server => isInstallable(server) && !isDeprecated(server))
        .sort((a, b) => (dateValue(b.publishedAt) ?? 0) - (dateValue(a.publishedAt) ?? 0))
        .filter(server => count(server.id) <= MAX_PER_PUBLISHER)
        .slice(0, MAX_NEW);
}

/**
 * From when the changes are read. Never later than the last pull, or a server that was deleted or
 * deprecated in between would stay in the list as healthy.
 * shortcut: without a known pull (a restored backup) the newest registry date in the list stands in for it, which
 * is too late when a live search added a newer server. Store the time of the pull in the backup when that is reported.
 */
function changesSince(stored: MCPServer[], updatedSince?: string, lastPull?: string): string {
    if (updatedSince) return updatedSince;
    const now = Date.now();
    const newest = stored.reduce((latest, server) => Math.max(latest, dateValue(registryUpdatedAt(server)) ?? 0), 0);
    const known = Date.parse(lastPull ?? '') || (newest > 0 ? newest - DAY_MS : now);
    return new Date(Math.min(known, now - RECENT_DAYS * DAY_MS)).toISOString();
}

export async function pullOfficialRegistry({ stored, updatedSince, lastPull, onPage, abortSignal }: PullOptions): Promise<PullResult> {
    const ids = new Set(stored.map(server => server.id.toLowerCase()));
    const repos = new Set(stored
        .filter(server => parseSources(server).some(source => source !== 'mcp-registry'))
        .map(server => normalizeRepoUrl(server.repository?.url)).filter(Boolean));
    const wanted = (server: MCPServer) =>
        isMainVendor(server.id) || ids.has(server.id.toLowerCase()) || repos.has(normalizeRepoUrl(server.repository?.url));

    let requests = 0;
    const emit = (servers: MCPServer[]) => onPage?.(servers, ++requests);
    const warnings: string[] = [];
    if (!updatedSince) {
        const failed = await readVendors(emit, abortSignal);
        if (failed.length > 0) warnings.push(`The MCP registry did not answer for ${failed.length} of ${MAIN_VENDORS.length} main vendors.`);
    }

    const since = changesSince(stored, updatedSince, lastPull);
    const candidates: MCPServer[] = [];
    const deleted: string[] = [];
    let cursor: string | undefined;
    for (let pages = 0; pages < MAX_PAGES && (pages === 0 || cursor); pages++) {
        const page = await readPage({ updated_since: since, ...(cursor ? { cursor } : {}) }, abortSignal);
        candidates.push(...page.servers.filter(server => !wanted(server)));
        deleted.push(...page.deleted);
        emit(page.servers.filter(wanted));
        cursor = page.next;
    }
    emit(pickNew(candidates, stored));

    if (cursor) warnings.push('The MCP registry had more changes than one sync reads, so the list is not complete.');
    return { complete: !cursor && warnings.length === 0, deleted, warnings };
}

/** The word of the search box that the registry is asked for, or null when there is none it can use. */
export function registrySearchWord(query: string): string | null {
    const longest = parseSearch(query).words.reduce((best, word) => (word.length > best.length ? word : best), '');
    return longest.length >= MIN_SEARCH_LENGTH ? longest : null;
}

export interface RegistrySearchResult {
    servers: MCPServer[];
    /** True when the registry holds more matches than were read. */
    more: boolean;
}

/**
 * Looks in the whole registry. It matches one piece of text in a name and answers in name order, so this
 * asks for the publisher and for the name, and then applies the full query and the order of the app.
 */
export async function searchOfficialRegistry(query: string, signal?: AbortSignal): Promise<RegistrySearchResult> {
    const word = registrySearchWord(query);
    if (!word) return { servers: [], more: false };
    const [publisher, name] = await Promise.all([readPage({ search: `.${word}/` }, signal), readPage({ search: word }, signal)]);
    const found = new Map([...publisher.servers, ...name.servers].map(server => [server.id, server]));
    const matches = Array.from(found.values()).filter(compileSearch('mcp', query).matches);
    return { servers: sortByMatch('mcp', matches, query), more: Boolean(publisher.next || name.next) };
}
