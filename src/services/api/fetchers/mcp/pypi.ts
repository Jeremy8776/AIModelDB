/**
 * PyPI MCP fetcher (pypi.org).
 *
 * PyPI removed its XML-RPC keyword search and never shipped a JSON search API,
 * so we can't mirror npm's `?text=keyword` query directly. Instead we use two
 * supported, unauthenticated public APIs:
 *
 *   1. Simple Index (PEP 691):  GET https://pypi.org/simple/
 *      → { projects: [{ name }, ...] } for every project on PyPI (one request).
 *      We filter names to the `mcp-server` / `mcp_server` token pattern.
 *
 *   2. Per-package JSON:        GET https://pypi.org/pypi/<name>/json
 *      → full metadata (version, summary, license, project_urls, releases).
 *      We enrich a bounded number of the filtered candidates so the sync stays
 *      fast and polite: a name-only record has no repo/license and would just
 *      be noise. Each sync carries on after the last name of the one before, so
 *      repeated syncs cover the whole list and then start again.
 *
 * Each enriched package maps to an MCPServer with a pre-filled `packages[]`
 * entry so the user gets `uvx <name>` for free in the Quick Start panel. The id
 * is always `io.pypi.<name>`; the merge layer joins it to a curated record only
 * when that record names the same package.
 */

import { MCPServer, MCPPackage } from '../../../../types';
import { identifyLicenseText, licenseInfoFrom } from '../../utils/license-utils';
import { fetchSourceJson, SourceHttpError } from '../../utils/source-http';
import { requireList, trackParts } from '../../utils/source-result';

const SIMPLE_INDEX_URL = 'https://pypi.org/simple/';
const PACKAGE_JSON_BASE = 'https://pypi.org/pypi';
const SIMPLE_ACCEPT = 'application/vnd.pypi.simple.v1+json';
/** The last name read. A name, not a position: new packages shift every position after them. */
const POSITION_KEY = 'aiModelDB_pypiLastName';

// Token pattern that signals "this is an MCP server" rather than an unrelated
// package that merely contains "mcp" (e.g. a company acronym). Requires the
// explicit `mcp-server` / `mcp_server` token in the project name.
const MCP_NAME_PATTERN = /(?:^mcp[-_]server)|(?:[-_]mcp[-_]server)/i;

interface PyPIInfo {
    name: string;
    version?: string;
    summary?: string | null;
    description?: string | null;
    home_page?: string | null;
    license?: string | null;
    license_expression?: string | null;
    classifiers?: string[];
    keywords?: string | string[] | null;
    project_urls?: Record<string, string> | null;
    author?: string | null;
}

interface PyPIReleaseFile {
    upload_time_iso_8601?: string;
}

interface PyPIPackageResponse {
    info: PyPIInfo;
    releases?: Record<string, PyPIReleaseFile[]>;
}

/**
 * Resolve a human license name from the messy PyPI license fields, in priority
 * order: explicit `license_expression` (SPDX), then a `License :: OSI Approved`
 * classifier, then the freeform `license` field (truncated if it's a full
 * license body rather than a short name).
 */
function resolveLicense(info: PyPIInfo): string | null {
    if (info.license_expression) return info.license_expression;

    const osi = (info.classifiers || []).find(c => c.startsWith('License :: OSI Approved :: '));
    if (osi) {
        const name = osi.replace('License :: OSI Approved :: ', '').replace(/ License$/, '');
        if (name) return name;
    }
    const other = (info.classifiers || []).find(c => c.startsWith('License :: ') && c !== 'License :: OSI Approved');
    if (other) {
        const name = other.replace('License :: ', '');
        if (name && !name.startsWith('OSI Approved')) return name;
    }

    const raw = (info.license || '').trim();
    if (raw && raw.length <= 60 && !raw.includes('\n')) return raw;
    return identifyLicenseText(raw);
}

/** Pick a repository URL from project_urls (Repository/Source/Homepage) or home_page. */
function resolveRepository(info: PyPIInfo): string | null {
    const urls = info.project_urls || {};
    // Prefer keys that explicitly mean "source code".
    for (const [key, value] of Object.entries(urls)) {
        const k = key.toLowerCase();
        if ((k === 'repository' || k === 'source' || k === 'source code' || k === 'github') && value) {
            return value;
        }
    }
    // Then any github.com homepage.
    for (const value of Object.values(urls)) {
        if (typeof value === 'string' && /github\.com/i.test(value)) return value;
    }
    if (info.home_page && /github\.com/i.test(info.home_page)) return info.home_page;
    return null;
}

function normalizeKeywords(keywords: PyPIInfo['keywords']): string[] {
    if (!keywords) return [];
    if (Array.isArray(keywords)) return keywords.filter(Boolean);
    // PyPI keywords are usually a comma- or space-separated string.
    return keywords.split(/[,\s]+/).map(k => k.trim()).filter(Boolean);
}

/** Latest release upload timestamp for the current version (or null). */
function latestUploadTime(data: PyPIPackageResponse): string | null {
    const version = data.info.version;
    if (!version) return null;
    const files = data.releases?.[version];
    if (!files || files.length === 0) return null;
    return files[0].upload_time_iso_8601 ?? null;
}

/**
 * Map a per-package PyPI JSON response to our canonical MCPServer.
 *
 * Identity: `io.pypi.<name>` (PyPI names are globally unique, so this is stable).
 */
export function mapPyPIPackageToMCPServer(data: PyPIPackageResponse): MCPServer {
    const info = data.info;
    const repoUrl = resolveRepository(info);
    // Own namespace, never the repository's id: the repository URL is the
    // publisher's claim (see SELF_DECLARED_MCP_SOURCES in entityMerge).
    const id = `io.pypi.${info.name}`.toLowerCase();

    const pkg: MCPPackage = {
        registryType: 'pypi',
        identifier: info.name,
        version: info.version ?? null,
        runtimeHint: 'python',
        transport: { type: 'stdio' },
    };

    const license = resolveLicense(info);
    const uploaded = latestUploadTime(data);
    const homepage = info.project_urls?.Homepage || info.home_page || null;

    return {
        id,
        name: info.name,
        description: info.summary ?? null,
        version: info.version ?? null,
        repository: repoUrl ? { url: repoUrl, source: 'github' } : null,
        websiteUrl: homepage,
        packages: [pkg],
        remotes: undefined,
        capabilities: undefined,
        source: 'pypi',
        publishedAt: uploaded,
        updatedAt: uploaded,
        namespaceVerified: false,
        imageVerified: false,
        directoryVerified: false,
        license: licenseInfoFrom(license),
        tags: normalizeKeywords(info.keywords),
        downloads: null,
        isFavorite: false,
        editedFields: [],
        _meta: {
            'io.pypi': {
                pypiName: info.name,
                pypiUrl: `https://pypi.org/project/${info.name}/`,
                author: info.author ?? null,
            },
        },
    };
}

/** Every project name on PyPI that looks like an MCP server, in a fixed order. */
async function fetchCandidateNames(signal?: AbortSignal): Promise<string[]> {
    const data = await fetchSourceJson<{ projects?: unknown }>(SIMPLE_INDEX_URL, { headers: { Accept: SIMPLE_ACCEPT }, signal });
    return requireList<{ name: string }>(data?.projects, 'PyPI')
        .map(p => p.name)
        .filter(name => MCP_NAME_PATTERN.test(name))
        .sort();
}

/** The next names to read: those after `last`, going round to the start. Pure. */
export function nextPyPINames(names: string[], last: string | null, count: number): string[] {
    const start = last === null ? 0 : names.findIndex(name => name > last);
    const from = start === -1 ? 0 : start;
    return [...names.slice(from), ...names.slice(0, from)].slice(0, count);
}

function readPosition(): string | null {
    try { return localStorage.getItem(POSITION_KEY); } catch { return null; }
}

function savePosition(name: string): void {
    try { localStorage.setItem(POSITION_KEY, name); } catch { /* the next sync reads the same names again */ }
}

export interface PyPIFetchOptions {
    /**
     * Max packages to enrich via per-package JSON. The Simple Index returns
     * thousands of `mcp-server` name matches; we enrich a bounded slice to keep
     * the sync fast and avoid hammering PyPI. Default 120.
     */
    maxPackages?: number;
    /** Concurrency for per-package JSON fetches. Default 6. */
    concurrency?: number;
    /** Optional callback after each enriched batch; useful for streaming UI. */
    onPage?: (servers: MCPServer[]) => void;
    /** Told what is missing when only part of the source could be read. */
    onWarning?: (message: string) => void;
    abortSignal?: AbortSignal;
}

/**
 * Enumerate MCP-server packages on PyPI via the Simple Index, then enrich a
 * bounded number through the per-package JSON API. Deduped by mapped id so a
 * package whose GitHub repo is also surfaced by another source merges cleanly.
 */
export async function fetchMCPServersFromPyPI(
    options: PyPIFetchOptions = {}
): Promise<MCPServer[]> {
    const maxPackages = options.maxPackages ?? 120;
    const concurrency = Math.max(1, options.concurrency ?? 6);

    const signal = options.abortSignal;

    const candidates = nextPyPINames(await fetchCandidateNames(signal), readPosition(), maxPackages);
    const seen = new Map<string, MCPServer>();
    const parts = trackParts();
    let firstFailed = candidates.length;

    /** Null for a package that is listed but gone. That is normal, not a failure. */
    const readPackage = async (name: string): Promise<PyPIPackageResponse | null> => {
        try {
            return await fetchSourceJson<PyPIPackageResponse>(`${PACKAGE_JSON_BASE}/${encodeURIComponent(name)}/json`, { signal });
        } catch (err) {
            if (err instanceof SourceHttpError && err.status === 404) return null;
            throw err;
        }
    };

    // Bounded worker pool over the candidate names keeps PyPI happy.
    let cursor = 0;
    const worker = async () => {
        while (cursor < candidates.length) {
            const index = cursor++;
            const data = await parts.attempt(() => readPackage(candidates[index]));
            if (data === undefined) firstFailed = Math.min(firstFailed, index);
            if (!data?.info?.name) continue;
            const server = mapPyPIPackageToMCPServer(data);
            if (seen.has(server.id)) continue;
            seen.set(server.id, server);
            options.onPage?.([server]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, candidates.length) }, worker));

    const warnings = parts.finish(seen.size);
    // Carry on from the first package that failed, unless that one was first this time as well:
    // one broken package must not hold the list up for ever.
    const done = firstFailed > 0 ? candidates.slice(0, firstFailed) : candidates;
    if (done.length) savePosition(done[done.length - 1]);
    warnings.forEach(warning => options.onWarning?.(warning));

    return Array.from(seen.values());
}
