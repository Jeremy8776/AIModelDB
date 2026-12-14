/**
 * Copy-paste connection snippets for agents, shown in Settings > Agent Access.
 * Pure so the exact text is unit-tested.
 */

export const MCP_SERVER_NAME = 'ai-model-db';

/** One-line command for Claude Code. */
export function claudeCodeCommand(url: string, token: string): string {
    return `claude mcp add --transport http ${MCP_SERVER_NAME} ${url} --header "Authorization: Bearer ${token}"`;
}

/** mcpServers JSON block, the format Cursor, Windsurf, VS Code and most other clients read. */
export function mcpServersJson(url: string, token: string): string {
    return JSON.stringify({
        mcpServers: {
            [MCP_SERVER_NAME]: {
                type: 'http',
                url,
                headers: { Authorization: `Bearer ${token}` },
            },
        },
    }, null, 2);
}

/** Token with all but the last four characters hidden, for display. */
export function maskToken(token: string): string {
    if (token.length <= 4) return '••••';
    return `${'•'.repeat(12)}${token.slice(-4)}`;
}
