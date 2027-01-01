/**
 * Builds what a user pastes to run an MCP server: a plain command, or the config of an MCP client.
 * The detail panel and the agent tool get_install_config both use this, so they cannot disagree.
 *
 * Invariants:
 *  - It only returns text. Nothing here writes to a config file.
 *  - Secrets and required values are placeholders such as <API_KEY>. Optional ones are left out
 *    and named in `optional`.
 *  - Record text comes from public registries. A shell command is only given when every word can be
 *    quoted safely in cmd, PowerShell and bash. Otherwise the command is null and the JSON remains.
 */
import type { MCPPackage, MCPServer } from '../types';
import { argsToWords, fillTemplate, hasPlaceholder, placeholder, plainText } from './mcpArgs';

export const CONFIG_CLIENTS = ['claude-code', 'json', 'vscode'] as const;
export type ConfigClient = typeof CONFIG_CLIENTS[number];

interface StdioLaunch { kind: 'stdio'; command: string; args: string[]; env: Record<string, string> }
interface HttpLaunch { kind: 'http' | 'sse'; url: string; headers: Record<string, string> }

export interface LaunchOption {
    /** "npm · @acme/fs", "HTTP · https://..." */
    label: string;
    launch: StdioLaunch | HttpLaunch;
    /** Names of settings the record calls optional, which are not in the config. */
    optional: string[];
    /** A command to run once, before the server can start. */
    setup?: string;
}

/** A bundle the user downloads and opens in the client, instead of a command. */
export interface BundleDownload { url: string; sha256: string | null }

type Setting = { name: string; isRequired?: boolean; default?: string; value?: string };

function readSettings(settings: Setting[] | undefined): { values: Record<string, string>; optional: string[] } {
    const values: Record<string, string> = {};
    const optional: string[] = [];
    for (const setting of settings ?? []) {
        const name = plainText(setting.name);
        if (!name) continue;
        const given = setting.value ? fillTemplate(setting.value) : '';
        if (setting.isRequired || (given && !hasPlaceholder(given))) values[name] = given || plainText(setting.default) || placeholder(name);
        else optional.push(name);
    }
    return { values, optional };
}

// Options of npx and uvx whose next word is their value, so it is not the command to run.
const TAKES_VALUE = new Set(['--package', '-p', '--from', '--with', '--python', '--index-url', '--extra-index-url', '--registry']);

/** True when the publisher's runtime arguments already name the package and what to run. */
function alreadyRuns(words: string[], id: string): boolean {
    const named = words.some(word => [word, word.slice(word.indexOf('=') + 1)].some(text => text === id || ['@', '==', '['].some(next => text.startsWith(id + next))));
    const last = words[words.length - 1] ?? '';
    return named && !last.startsWith('-') && !TAKES_VALUE.has(words[words.length - 2] ?? '');
}

/**
 * Puts the package after the runner's options. Some publishers list the server's own arguments as
 * runtime arguments. In front of the package, "npx mcp @acme/cli" would run another package, "mcp".
 */
function withPackage(runtime: string[], id: string, own: string[]): string[] {
    if (alreadyRuns(runtime, id)) return [...runtime, ...own];
    const bare = runtime.findIndex((word, i) => !word.startsWith('-') && !TAKES_VALUE.has(runtime[i - 1] ?? ''));
    const split = bare === -1 ? runtime.length : bare;
    return [...runtime.slice(0, split), id, ...runtime.slice(split), ...own];
}

function dockerWords(pkg: MCPPackage, id: string, runtime: string[], env: string[]): string[] {
    const own = runtime.filter(word => !['docker', 'run', '-i', '--rm', '-it', '--interactive', id].includes(word));
    const passed = env.filter(name => !own.some(word => word === name || word.startsWith(`${name}=`)));
    return ['run', '-i', '--rm', ...own, ...passed.flatMap(name => ['-e', name]), id, ...argsToWords(pkg.packageArguments)];
}

/** How to start one package. Null when the record does not say enough, or when it is a bundle to download. */
function packageLaunch(pkg: MCPPackage): LaunchOption | null {
    const id = plainText(pkg.identifier);
    if (!id || id.startsWith('-') || pkg.registryType === 'mcpb') return null;
    const runtime = argsToWords(pkg.runtimeArguments);
    const own = argsToWords(pkg.packageArguments);
    const { values: env, optional } = readSettings(pkg.environmentVariables);
    const option = (command: string, args: string[], setup?: string): LaunchOption => ({
        label: `${pkg.registryType === 'other' ? '' : `${pkg.registryType} · `}${id}`,
        launch: { kind: 'stdio', command, args, env }, optional, ...(setup ? { setup } : {}),
    });

    if (pkg.registryType === 'npm' || (pkg.registryType === 'other' && pkg.runtimeHint === 'node')) {
        return option('npx', withPackage(runtime.some(word => word === '-y' || word === '--yes') ? runtime : ['-y', ...runtime], id, own));
    }
    if (pkg.registryType === 'pypi' || (pkg.registryType === 'other' && pkg.runtimeHint === 'python')) return option('uvx', withPackage(runtime, id, own));
    if (pkg.registryType === 'oci' || (pkg.registryType === 'other' && pkg.runtimeHint === 'docker')) return option('docker', dockerWords(pkg, id, runtime, Object.keys(env)));
    if (pkg.registryType === 'nuget') return option('dnx', [id, '--yes', ...(own.length > 0 ? ['--', ...own] : [])]);
    // shortcut: assumes the program has the name of the crate, ask crates.io for bin_names when users report wrong names.
    if (pkg.registryType === 'cargo') return /^[\w-]+$/.test(id) ? option(id, own, `cargo install ${id}`) : null;
    return pkg.runtimeHint === 'binary' && /^[\w.-]+$/.test(id) ? option(id, own) : null;
}

const webUrl = (url: string | null | undefined): string | null => {
    const text = plainText(url);
    return /^https?:\/\/[^\s"'<>]+$/i.test(text) ? text : null;
};

export function launchOptions(server: MCPServer): LaunchOption[] {
    const local = (server.packages ?? []).map(packageLaunch).filter((option): option is LaunchOption => option !== null);
    const remote = (server.remotes ?? []).flatMap((endpoint): LaunchOption[] => {
        const url = webUrl(endpoint.url);
        if (!url || (endpoint.type !== 'streamable-http' && endpoint.type !== 'sse')) return [];
        const { values: headers, optional } = readSettings(endpoint.headers);
        const kind = endpoint.type === 'sse' ? 'sse' as const : 'http' as const;
        return [{ label: `${kind.toUpperCase()} · ${url}`, launch: { kind, url: fillTemplate(url), headers }, optional }];
    });
    return [...local, ...remote];
}

export function bundleDownloads(server: MCPServer): BundleDownload[] {
    return (server.packages ?? []).flatMap(pkg => {
        const url = pkg.registryType === 'mcpb' || /\.mcpb$/i.test(pkg.identifier) ? webUrl(pkg.identifier) : null;
        const sha256 = plainText(pkg.fileSha256).toLowerCase();
        return url?.startsWith('https://') ? [{ url, sha256: /^[0-9a-f]{64}$/.test(sha256) ? sha256 : null }] : [];
    });
}

/** "io.github.acme/fs-mcp" -> "fs-mcp". A bare "mcp" says nothing, so the owner names it: "com.stripe/mcp" -> "stripe". */
export function configName(server: Pick<MCPServer, 'id'>): string {
    const clean = (text = '') => text.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '');
    const parts = server.id.split('/').filter(Boolean);
    const last = clean(parts[parts.length - 1]);
    if (last && !/^(mcp|server|mcp-server)$/i.test(last)) return last;
    return clean(parts[parts.length - 2]?.split('.').pop()) || last || 'server';
}

/**
 * One command line that means the same in cmd, PowerShell and bash, or null when a word cannot be quoted for all three.
 * PowerShell reads curly quotes as plain ones, and it drops a bare -- in front of a .ps1 program, which is what npm installs.
 */
export function shellLine(words: string[]): string | null {
    const quoted = words.map(word => {
        if (word !== '--' && /^[\w@+=:./-]+$/.test(word)) return word; // a comma would make a list in PowerShell
        return word !== '' && !/["$`!%\\\u2018-\u201f]/.test(word) ? `"${word}"` : null;
    });
    return quoted.includes(null) ? null : quoted.join(' ');
}

/** The bare command that starts the server. Null for an endpoint. */
export function runCommand({ launch }: LaunchOption): string | null {
    return launch.kind === 'stdio' ? shellLine([launch.command, ...launch.args]) : null;
}

function claudeCodeCommand(name: string, { launch }: LaunchOption): string | null {
    const base = ['claude', 'mcp', 'add', '--transport'];
    if (launch.kind !== 'stdio') {
        return shellLine([...base, launch.kind, name, launch.url, ...Object.entries(launch.headers).flatMap(([key, value]) => ['--header', `${key}: ${value}`])]);
    }
    const env = Object.entries(launch.env).flatMap(([key, value]) => ['--env', `${key}=${value}`]);
    return shellLine(['claude', 'mcp', 'add', ...env, '--transport', 'stdio', name, '--', launch.command, ...launch.args]);
}

const filled = (key: string, values: Record<string, string>) => (Object.keys(values).length > 0 ? { [key]: values } : {});

/** The text to paste for this client. Null only for a Claude Code command that cannot be quoted safely. */
export function configFor(client: ConfigClient, server: Pick<MCPServer, 'id'>, option: LaunchOption): string | null {
    const name = configName(server);
    if (client === 'claude-code') return claudeCodeCommand(name, option);
    const { launch } = option;
    const entry = launch.kind === 'stdio'
        ? { ...(client === 'vscode' ? { type: 'stdio' } : {}), command: launch.command, args: launch.args, ...filled('env', launch.env) }
        : { type: launch.kind, url: launch.url, ...filled('headers', launch.headers) };
    return JSON.stringify({ [client === 'vscode' ? 'servers' : 'mcpServers']: { [name]: entry } }, null, 2);
}
