/**
 * PyPI MCP fetcher (pypi.org).
 *
 * PyPI has no search API. Its full index has over 4,000 names with "mcp-server" in them, most of them
 * unused, so the app starts from a public ranking instead:
 *
 *   1. https://hugovk.dev/top-pypi-packages/ : the 15,000 most downloaded packages, renewed each month.
 *      One file of 0.8 MB: { rows: [{ project, download_count }] }, downloads of the last 30 days.
 *   2. https://pypi.org/pypi/<name>/json : version, summary, licence and links, for each name in it
 *      with an "mcp" token that is a server and not a library (see NOT_SERVERS).
 *
 * Each package maps to an MCPServer with a `packages[]` entry, so Quick Start can show `uvx <name>`.
 * The id is always `io.pypi.<name>`; the merge layer joins it to a curated record only when that
 * record names the same package.
 */

import { MCPServer, MCPPackage } from '../../../../types';
import { identifyLicenseText, licenseInfoFrom } from '../../utils/license-utils';
import { fetchSourceJson, SourceHttpError } from '../../utils/source-http';
import { requireList, trackParts } from '../../utils/source-result';

const RANKING_URL = 'https://hugovk.dev/top-pypi-packages/top-pypi-packages.min.json';
const PACKAGE_JSON_BASE = 'https://pypi.org/pypi';

const MCP_TOKEN = /(?:^|[-_.])mcp(?:[-_.]|$)/i;
/** SDKs, client libraries, test tools and development builds with "mcp" in the name. Checked by hand on 01/01/2027. */
const NOT_SERVERS = new Set([
    'mcp', 'mcp-types', 'mcp-testing', 'mcp-use', 'mcp-agent', 'fast-agent-mcp', 'fastapi-mcp', 'django-mcp-server', 'uipath-mcp',
    'ha-mcp-dev', 'unifi-mcp-shared', 'dcc-mcp-core', 'deep-agentic-core-mcp', 'cisco-ai-mcp-scanner',
]);
/** Packages that connect a framework to MCP. */
const FRAMEWORK_PARTS = /^(?:langchain|llama-index|opentelemetry|openinference|nvidia-nat)-/;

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
export function mapPyPIPackageToMCPServer(data: PyPIPackageResponse, downloads: number | null = null): MCPServer {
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
        downloads,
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

interface RankedPackage { project: string; download_count: number }

/** The ranked packages that are MCP servers, most downloaded first. */
export const rankedServers = (rows: RankedPackage[]): RankedPackage[] =>
    rows.filter(({ project }) => MCP_TOKEN.test(project) && !NOT_SERVERS.has(project) && !FRAMEWORK_PARTS.test(project));

export interface PyPIFetchOptions {
    /** Packages whose details are read. Default 150; about 60 servers are in the ranking today. */
    maxPackages?: number;
    /** Requests at the same time. Default 6. */
    concurrency?: number;
    /** Optional callback after each package; useful for streaming UI. */
    onPage?: (servers: MCPServer[]) => void;
    /** Told what is missing when only part of the source could be read. */
    onWarning?: (message: string) => void;
    abortSignal?: AbortSignal;
}

export async function fetchMCPServersFromPyPI(options: PyPIFetchOptions = {}): Promise<MCPServer[]> {
    const signal = options.abortSignal;
    const ranking = await fetchSourceJson<{ rows?: unknown }>(RANKING_URL, { signal });
    const candidates = rankedServers(requireList<RankedPackage>(ranking?.rows, 'The PyPI ranking')).slice(0, options.maxPackages ?? 150);
    const found: Array<MCPServer | undefined> = [];
    const parts = trackParts();

    /** Null for a package that is ranked but gone. That is normal, not a failure. */
    const readPackage = async (name: string): Promise<PyPIPackageResponse | null> => {
        try {
            return await fetchSourceJson<PyPIPackageResponse>(`${PACKAGE_JSON_BASE}/${encodeURIComponent(name)}/json`, { signal });
        } catch (err) {
            if (err instanceof SourceHttpError && err.status === 404) return null;
            throw err;
        }
    };

    let cursor = 0;
    const worker = async () => {
        while (cursor < candidates.length) {
            const index = cursor++;
            const { project, download_count } = candidates[index];
            const data = await parts.attempt(() => readPackage(project));
            if (!data?.info?.name) continue;
            found[index] = mapPyPIPackageToMCPServer(data, download_count);
            options.onPage?.([found[index]]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(Math.max(1, options.concurrency ?? 6), candidates.length) }, worker));

    const servers = found.filter((server): server is MCPServer => !!server);
    parts.finish(servers.length).forEach(warning => options.onWarning?.(warning));
    return servers;
}
