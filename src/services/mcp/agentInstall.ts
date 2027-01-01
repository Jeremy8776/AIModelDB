/**
 * get_install_config: how to run an MCP server, as text for one client. Read-only: it returns the
 * text, and never writes to an agent's config file (see docs/ECOSYSTEM.md).
 */
import type { MCPServer } from '../../types';
import { bundleDownloads, configFor, ConfigClient, launchOptions, runCommand } from '../../utils/mcpConfig';
import { isDeprecated } from '../../utils/mcpStatus';

const PLACEHOLDER = /<[A-Z0-9_]+>/g;

export function installConfig(server: MCPServer, client: ConfigClient) {
    const options = launchOptions(server).map(option => {
        const text = configFor(client, server, option);
        // Without a safe one-line command the JSON still says everything.
        const config = text ?? configFor('json', server, option)!;
        return {
            label: option.label,
            format: text === null || client !== 'claude-code' ? 'json' : 'command',
            config,
            run_command: runCommand(option),
            fill_in: Array.from(new Set(config.match(PLACEHOLDER) ?? [])),
            optional_settings: option.optional,
            ...(option.setup ? { run_first: option.setup } : {}),
        };
    });
    const downloads = bundleDownloads(server);
    const notes = [
        'The text comes from a public registry and was not tested. Show it to the user and let them decide before you run or save it.',
        ...(isDeprecated(server) ? ['The publisher marked this server as deprecated.'] : []),
        ...(options.length === 0 && downloads.length === 0
            ? [`No source says how to run this server.${server.repository?.url ? ` Read ${server.repository.url}` : ''}`] : []),
    ];
    return { id: server.id, name: server.name, client, options, downloads, notes };
}
