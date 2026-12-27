import { describe, expect, it } from 'vitest';
import { yaml, toml } from '../electron/mcp/config-formats.js';
import { applyEntry, entryStatus, harnessDefinitions } from '../electron/mcp/harnesses.js';

const URL_ = 'http://127.0.0.1:47821/mcp';
const NAME = 'ai-model-db';

describe('YAML block editor (Hermes)', () => {
    const base = [
        'model: glm',
        'mcp_servers:',
        '  blender:',
        '    command: uvx',
        '    enabled: false',
        '',
        '  noma:',
        '    url: https://noma.properties/api/mcp',
        'other: 1',
        '',
    ].join('\n');
    const entry = { url: URL_, headers: { Authorization: 'Bearer t' }, enabled: true };

    it('inserts under mcp_servers with the file\'s indent, leaving other lines alone', () => {
        const out = yaml.apply(base, 'mcp_servers', NAME, entry);
        expect(out).toContain('mcp_servers:\n  ai-model-db:\n    url: "http://127.0.0.1:47821/mcp"\n    headers:\n      Authorization: "Bearer t"\n    enabled: true\n  blender:');
        expect(out.endsWith('other: 1\n')).toBe(true);
    });

    it('replaces an existing entry in place and removes it cleanly', () => {
        const once = yaml.apply(base, 'mcp_servers', NAME, entry);
        const twice = yaml.apply(once, 'mcp_servers', NAME, { ...entry, headers: { Authorization: 'Bearer u' } });
        expect(twice.match(/ai-model-db:/g)).toHaveLength(1);
        expect(twice).toContain('Bearer u');
        expect(yaml.remove(twice, 'mcp_servers', NAME)).toBe(base);
    });

    it('adds the root key when missing and keeps CRLF', () => {
        const out = yaml.apply('model: x\r\n', 'mcp_servers', NAME, entry);
        expect(out).toBe('model: x\r\nmcp_servers:\r\n  ai-model-db:\r\n    url: "http://127.0.0.1:47821/mcp"\r\n    headers:\r\n      Authorization: "Bearer t"\r\n    enabled: true\r\n');
    });

    it('refuses an entry written inline, instead of adding a second key', () => {
        const text = 'mcp_servers:\n  ai-model-db: {url: "http://127.0.0.1:47821/mcp", enabled: true}\n';
        expect(() => yaml.apply(text, 'mcp_servers', NAME, entry)).toThrow(/inline/);
        expect(() => yaml.read(text, 'mcp_servers', NAME)).toThrow(/inline/);
    });

    it('edits an entry whose key line has a comment, instead of adding a second key', () => {
        const text = 'mcp_servers:\n  ai-model-db:   # my note\n    url: "old"\n  other:\n    url: x\n';
        const out = yaml.apply(text, 'mcp_servers', NAME, entry);
        expect(out.match(/ai-model-db:/g)).toHaveLength(1);
        expect(out).toContain('  ai-model-db:   # my note\n    url: "http://127.0.0.1:47821/mcp"');
        expect(out).not.toContain('old');
        expect(yaml.read(out, 'mcp_servers', NAME)).toBe(yaml.expected(out, 'mcp_servers', NAME, entry));
        expect(yaml.remove(out, 'mcp_servers', NAME)).toBe('mcp_servers:\n  other:\n    url: x\n');
    });

    it('refuses an inline mapping', () => {
        expect(() => yaml.apply('mcp_servers: {}\n', 'mcp_servers', NAME, entry)).toThrow(/inline/);
    });
});

describe('TOML block editor (Codex)', () => {
    const base = 'model = "o3"\n\n[mcp_servers.node_repl]\ncommand = "node"\n\n[mcp_servers.node_repl.env]\nA = "1"\n';
    const entry = { url: URL_, http_headers: { Authorization: 'Bearer t' } };

    it('appends a table and removes it back to the original', () => {
        const out = toml.apply(base, 'mcp_servers', NAME, entry);
        expect(out).toBe(`${base}\n[mcp_servers.ai-model-db]\nurl = "${URL_}"\nhttp_headers = { "Authorization" = "Bearer t" }\n`);
        expect(toml.remove(out, 'mcp_servers', NAME)).toBe(base);
    });

    it('replaces its table and sub-tables but not neighbours', () => {
        const withOld = `[mcp_servers.ai-model-db]\nurl = "old"\n\n[mcp_servers.ai-model-db.env]\nX = "1"\n\n[other]\nk = 1\n`;
        const out = toml.apply(withOld, 'mcp_servers', NAME, entry);
        expect(out).not.toContain('old');
        expect(out).not.toContain('ai-model-db.env');
        expect(out).toContain('[other]\nk = 1');
    });

    it('keeps comments that sit between its table and the next one', () => {
        const text = 'model = "o3"\n\n[mcp_servers.ai-model-db]\nurl = "old"\n\n# About the next table\n# (keep)\n[other]\nk = 1\n';
        const applied = toml.apply(text, 'mcp_servers', NAME, entry);
        expect(applied).toContain('\n\n# About the next table\n# (keep)\n[other]');
        expect(applied).not.toContain('old');
        expect(toml.remove(applied, 'mcp_servers', NAME)).toBe('model = "o3"\n\n# About the next table\n# (keep)\n[other]\nk = 1\n');
    });

    it('refuses a top-level inline or dotted mcp_servers, which a table cannot extend', () => {
        const entry = { url: URL_ };
        expect(() => toml.apply('model = "o3"\nmcp_servers = {}\n', 'mcp_servers', NAME, entry)).toThrow(/inline/);
        expect(() => toml.apply('mcp_servers.other.command = "x"\n', 'mcp_servers', NAME, entry)).toThrow(/inline/);
        // A key of the same name inside another table is that table's, not the root.
        expect(() => toml.apply('[profile]\nmcp_servers = 1\n', 'mcp_servers', NAME, entry)).not.toThrow();
    });

    it('refuses an inline-table entry', () => {
        expect(() => toml.apply('[mcp_servers]\nai-model-db = { url = "x" }\n', 'mcp_servers', NAME, entry)).toThrow(/inline/);
    });
});

describe('agent definitions', () => {
    const defs = harnessDefinitions({ home: 'C:/Users/u', appData: 'C:/Users/u/AppData/Roaming', localAppData: 'C:/Users/u/AppData/Local', platform: 'win32' });
    const def = (id) => defs.find(d => d.id === id);

    it('covers the agents people asked for', () => {
        expect(defs.map(d => d.id)).toEqual(expect.arrayContaining(['claude-code', 'claude-desktop', 'cursor', 'windsurf', 'vscode', 'gemini-cli', 'kiro', 'lm-studio', 'codex', 'hermes', 'ollama']));
        expect(def('hermes').configPath.replace(/\\/g, '/')).toBe('C:/Users/u/AppData/Local/hermes/config.yaml');
    });

    it('reports status through the YAML and TOML editors', () => {
        const yamlText = applyEntry('', def('hermes'), URL_, 't');
        expect(entryStatus(yamlText, def('hermes'), URL_, 't')).toBe('current');
        expect(entryStatus(yamlText, def('hermes'), URL_, 'new')).toBe('stale');
        const tomlText = applyEntry('', def('codex'), URL_, 't');
        expect(entryStatus(tomlText, def('codex'), URL_, 't')).toBe('current');
        expect(entryStatus('[mcp_servers]\nai-model-db = {}\n', def('codex'), URL_, 't')).toBe('unreadable');
    });

    it('reports a JSON entry written in another key order as current', () => {
        const cursor = harnessDefinitions({ home: '/h', appData: '/a', platform: 'linux' }).find(d => d.id === 'cursor');
        const built = cursor.buildEntry(URL_, 't');
        const reordered = Object.fromEntries(Object.entries(built).reverse());
        expect(entryStatus(JSON.stringify({ mcpServers: { [NAME]: reordered } }), cursor, URL_, 't')).toBe('current');
    });

    it('treats Ollama as a launcher with nothing to write', () => {
        expect(entryStatus('{}', def('ollama'), URL_, 't')).toBe('launcher');
        expect(() => applyEntry('{}', def('ollama'), URL_, 't')).toThrow(/agents it runs/);
    });
});
