/** A name for servers that are only called "mcp" or "server": about 170 rows of the list, all alike. */
import type { MCPServer } from '../types';
import { normalizeRepoUrl } from './sourceHelpers';

const BARE = /^(the[\s_-]+)?(mcp|servers?)([\s_-]+(mcp|servers?))*$/i;

/** The same record, or a copy named after its repository ("acme/mcp"), or after its id without one. */
export function withTellingName(server: MCPServer): MCPServer {
    if (!BARE.test(server.name.trim()) || server.editedFields?.includes('name')) return server;
    const [host, owner, repo] = normalizeRepoUrl(server.repository?.url).split('/');
    return { ...server, name: host && owner && repo ? `${owner}/${repo}` : server.id.replace(/^io\.github\./i, '') };
}
