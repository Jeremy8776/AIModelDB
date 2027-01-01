/** The sources of an MCP sync, in the order their records are merged: the official registry first, because it names a server best. */
import type { MCPServer } from '../../types';
import { fetchMCPServersFromApify } from '../api/fetchers/mcp/apify';
import { fetchMCPServersFromAwesomeList } from '../api/fetchers/mcp/awesome-mcp';
import { fetchMCPServersFromCrates } from '../api/fetchers/mcp/crates';
import { fetchMCPServersFromDockerCatalog } from '../api/fetchers/mcp/docker-catalog';
import { fetchMCPServersFromDockerHub } from '../api/fetchers/mcp/docker-hub';
import { fetchMCPServersFromGitHubTopics } from '../api/fetchers/mcp/github-topics';
import { fetchMCPServersFromGlama } from '../api/fetchers/mcp/glama';
import { fetchMCPServersFromNpm } from '../api/fetchers/mcp/npm-registry';
import { fetchMCPServersFromPulse } from '../api/fetchers/mcp/pulsemcp';
import { fetchMCPServersFromPyPI } from '../api/fetchers/mcp/pypi';
import { fetchMCPReferenceServers } from '../api/fetchers/mcp/reference-servers';
import { pullOfficialRegistry } from '../api/fetchers/mcp/registry-pull';
import { fetchCloudflareMCPServers, fetchMicrosoftMCPServers } from '../api/fetchers/mcp/vendor-readmes';
import type { SourceJob, SourceSink } from './runEntitySources';
import { commitSourceSync, planSourceSync } from './syncCursor';

interface McpJobOptions {
    /** The list before the sync. The registry pull looks in it for publishers it already has. */
    stored: MCPServer[];
    fullRefresh: boolean;
    gitHubToken?: string;
    glamaApiKey?: string;
    signal: AbortSignal;
    /** Ids the registry has deleted. */
    onDeleted: (ids: string[]) => void;
}

type ListFetch = (options: { abortSignal: AbortSignal; onWarning: (message: string) => void }) => Promise<MCPServer[]>;

export function mcpSourceJobs({ stored, fullRefresh, gitHubToken, glamaApiKey, signal, onDeleted }: McpJobOptions): SourceJob<MCPServer>[] {
    /** A source that gives its whole list in one call. */
    const list = (key: string, fetchList: ListFetch, usesGitHub = false): SourceJob<MCPServer> => ({
        key, usesGitHub, run: async ({ add, warn }) => add(await fetchList({ abortSignal: signal, onWarning: warn })),
    });

    let deleted: string[] = [];
    const pullRegistry = async ({ add, warn }: SourceSink<MCPServer>) => {
        // Only what changed since the last successful pull, unless a full one is due (syncCursor.ts).
        const plan = planSourceSync('mcp-registry', { fullRefresh });
        const startedAt = Date.now();
        const result = await pullOfficialRegistry({ stored, updatedSince: plan.cutoffIso ?? undefined, lastPull: plan.lastPullIso ?? undefined, abortSignal: signal, onPage: add });
        if (signal.aborted) return;
        deleted = result.deleted;
        if (result.complete) commitSourceSync('mcp-registry', plan, startedAt, signal);
        result.warnings.forEach(warn);
    };

    return [
        { key: 'mcp-registry', run: pullRegistry, after: () => { if (deleted.length > 0) onDeleted(deleted); } },
        list('github', options => fetchMCPServersFromGitHubTopics({ gitHubToken, ...options }), true),
        list('packages', fetchMCPServersFromNpm),
        {
            key: 'glama',
            run: async ({ add }) => {
                // On by default and in need of a key, so without one it is skipped quietly.
                if (!glamaApiKey) return console.info('[MCP] Skipping Glama: no API key set in Settings > Data Sources');
                await fetchMCPServersFromGlama({ apiKey: glamaApiKey, maxServers: 1000, abortSignal: signal, onPage: add });
            },
        },
        list('pypi', fetchMCPServersFromPyPI),
        list('reference-servers', options => fetchMCPReferenceServers({ gitHubToken, ...options }), true),
        list('cloudflare', fetchCloudflareMCPServers),
        list('microsoft', fetchMicrosoftMCPServers),
        list('docker', fetchMCPServersFromDockerCatalog),
        list('docker-hub-mcp', fetchMCPServersFromDockerHub),
        { key: 'apify', run: async ({ add }) => { await fetchMCPServersFromApify({ abortSignal: signal, onPage: add }); } },
        list('pulsemcp', fetchMCPServersFromPulse),
        list('crates', fetchMCPServersFromCrates),
        list('awesome-mcp', fetchMCPServersFromAwesomeList),
    ];
}
