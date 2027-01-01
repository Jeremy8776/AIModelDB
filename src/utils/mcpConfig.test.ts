import { describe, expect, it } from 'vitest';
import type { MCPPackage, MCPServer } from '../types';
import { bundleDownloads, configFor, configName, launchOptions, runCommand, shellLine } from './mcpConfig';

const server = (over: Partial<MCPServer>): MCPServer => ({ id: 'io.github.acme/fs', name: 'fs', source: 'mcp-registry', ...over });
const command = (pkg: MCPPackage) => { const [option] = launchOptions(server({ packages: [pkg] })); return option ? runCommand(option) : null; };
const json = (s: MCPServer, client: 'json' | 'vscode' = 'json') => JSON.parse(configFor(client, s, launchOptions(s)[0])!);

describe('run command', () => {
    it('uses the runner of each package registry', () => {
        expect(command({ registryType: 'npm', identifier: '@scope/foo' })).toBe('npx -y @scope/foo');
        expect(command({ registryType: 'pypi', identifier: 'foo-bar' })).toBe('uvx foo-bar');
        expect(command({ registryType: 'oci', identifier: 'ghcr.io/foo/bar' })).toBe('docker run -i --rm ghcr.io/foo/bar');
        expect(command({ registryType: 'nuget', identifier: 'Foo.Mcp' })).toBe('dnx Foo.Mcp --yes');
        expect(command({ registryType: 'other', identifier: 'foo' })).toBeNull();
        expect(launchOptions(server({ packages: [{ registryType: 'cargo', identifier: 'foo-mcp' }] }))[0]).toMatchObject({ setup: 'cargo install foo-mcp', launch: { command: 'foo-mcp' } });
    });

    it('adds the package once when the publisher already names it', () => {
        const npm = (runtimeArguments: unknown[]) => command({ registryType: 'npm', identifier: '@c/p', runtimeArguments });
        expect(npm([{ type: 'positional', value: '-y' }, { type: 'positional', value: '-p' }, { type: 'positional', value: '@c/p' }, { type: 'positional', value: 'c-mcp' }])).toBe('npx -y -p @c/p c-mcp');
        expect(npm([{ type: 'named', name: '--package', value: '@c/p' }, { type: 'positional', value: 'c-mcp' }])).toBe('npx -y --package @c/p c-mcp');
        expect(npm([{ type: 'positional', value: '-y' }])).toBe('npx -y @c/p');
        // Never another package: "npx -y mcp @c/p" would run the npm package "mcp".
        expect(npm([{ type: 'positional', value: 'mcp' }])).toBe('npx -y @c/p mcp');
        expect(command({ registryType: 'pypi', identifier: 'core', runtimeArguments: [{ type: 'named', name: '--with', value: 'core[pg]' }] })).toBe('uvx --with "core[pg]" core');
    });

    it('keeps the dashes of a named argument, fills templates and leaves out optional ones', () => {
        expect(command({
            registryType: 'npm', identifier: 'x', packageArguments: [
                { type: 'named', name: '--port', value: '3000' },
                { type: 'named', name: 'root', isRequired: true, valueHint: 'directory' },
                { type: 'named', name: '--verbose', description: 'More output' },
                { type: 'named', name: '--mode', default: 'fast' },
                { type: 'positional', value: '{db}', variables: { db: { default: 'main', isRequired: true } } },
            ],
        })).toBe('npx -y x --port 3000 --root "<DIRECTORY>" main');
    });

    it('does not repeat docker options, and passes the settings into the container', () => {
        expect(command({
            registryType: 'oci', identifier: 'acme/x:1', runtimeArguments: [{ type: 'named', name: '-i' }, { type: 'named', name: '--rm' }],
            environmentVariables: [{ name: 'KEY', isRequired: true }, { name: 'DEBUG' }],
        })).toBe('docker run -i --rm -e KEY acme/x:1');
    });
});

describe('client config', () => {
    const local = server({ packages: [{ registryType: 'npm', identifier: '@acme/fs', environmentVariables: [{ name: 'API_KEY', isRequired: true, isSecret: true }, { name: 'DEBUG' }] }] });
    const remote = server({ id: 'com.stripe/mcp', remotes: [{ type: 'streamable-http', url: 'https://{region}.stripe.com/mcp', headers: [{ name: 'Authorization', value: 'Bearer {token}', isRequired: true }, { name: 'X-Team' }] }] });

    it('writes the shape each client reads, with placeholders for the keys', () => {
        expect(json(local)).toEqual({ mcpServers: { fs: { command: 'npx', args: ['-y', '@acme/fs'], env: { API_KEY: '<API_KEY>' } } } });
        expect(json(local, 'vscode').servers.fs.type).toBe('stdio');
        expect(json(remote)).toEqual({ mcpServers: { stripe: { type: 'http', url: 'https://<REGION>.stripe.com/mcp', headers: { Authorization: 'Bearer <TOKEN>' } } } });
        expect(launchOptions(remote)[0].optional).toEqual(['X-Team']);
    });

    it('builds the Claude Code command', () => {
        expect(configFor('claude-code', local, launchOptions(local)[0])).toBe('claude mcp add --env "API_KEY=<API_KEY>" --transport stdio fs "--" npx -y @acme/fs');
        expect(configFor('claude-code', remote, launchOptions(remote)[0])).toBe('claude mcp add --transport http stripe "https://<REGION>.stripe.com/mcp" --header "Authorization: Bearer <TOKEN>"');
    });

    it('gives no command line for text that a shell could run', () => {
        for (const bad of ['a"b', 'a$(calc)', 'a`b`', 'a%PATH%', '']) expect(shellLine(['npx', bad])).toBeNull();
        expect(shellLine(['x', 'a & calc'])).toBe('x "a & calc"');
        const nasty = server({ packages: [{ registryType: 'npm', identifier: 'x$(calc)\u202e\n' }] });
        const [option] = launchOptions(nasty);
        expect(runCommand(option)).toBeNull();
        expect(configFor('claude-code', nasty, option)).toBeNull();
        expect(json(nasty).mcpServers.fs.args).toEqual(['-y', 'x$(calc)']);
    });

    it('gives no command line for curly quotes, which PowerShell reads as plain ones', () => {
        for (const quote of '\u2018\u2019\u201a\u201b\u201c\u201d\u201e\u201f') expect(shellLine(['npx', `x${quote}; calc; echo ${quote}y`])).toBeNull();
        const nasty = server({ packages: [{ registryType: 'npm', identifier: '@acme/fs', packageArguments: [{ type: 'positional', value: 'x\u201d; calc; echo \u201dy' }] }] });
        const [option] = launchOptions(nasty);
        expect(runCommand(option)).toBeNull();
        expect(configFor('claude-code', nasty, option)).toBeNull();
    });

    it('quotes a bare --, which PowerShell would drop', () => {
        expect(shellLine(['npx', '-y', 'x', '--', '--port', '1'])).toBe('npx -y x "--" --port 1');
    });

    it('ignores endpoints that are not web addresses', () => {
        expect(launchOptions(server({ remotes: [{ type: 'sse', url: 'javascript:alert(1)' }, { type: 'websocket', url: 'wss://x' }] }))).toEqual([]);
    });

    it('names the entry after the server, or its owner when the name says nothing', () => {
        expect(configName({ id: 'io.github.acme/Files MCP' })).toBe('Files-MCP');
        expect(configName({ id: 'acme/mcp' })).toBe('acme');
        expect(configName({ id: 'io.github.acme-labs/mcp-server' })).toBe('acme-labs');
    });
});

it('offers a bundle as a download with its checksum', () => {
    const url = 'https://github.com/a/b/releases/download/v1/b.mcpb';
    const s = server({ packages: [{ registryType: 'mcpb', identifier: url, fileSha256: 'A'.repeat(64) }, { registryType: 'other', identifier: url }] });
    expect(bundleDownloads(s)).toEqual([{ url, sha256: 'a'.repeat(64) }, { url, sha256: null }]);
    expect(launchOptions(s)).toEqual([]);
});
