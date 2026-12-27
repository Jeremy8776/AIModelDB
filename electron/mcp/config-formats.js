/**
 * Block-level editing of one named MCP entry in YAML (Hermes) and TOML (Codex)
 * config files, without a parser dependency.
 *
 * These edit text, not a parsed tree, so they stay deliberately narrow:
 * - They only add, replace or remove the block for ENTRY_NAME. Every other
 *   line, comment and blank line is left byte for byte as it was. That includes a comment
 *   on the YAML key line and comments between our TOML table and the next one.
 * - When the file uses a shape they cannot edit safely (an inline
 *   `mcp_servers: {}` or inline entry in YAML; an inline-table entry, or an
 *   inline or dotted top-level `mcp_servers` in TOML), they throw
 *   UnreadableConfigError and the caller tells the user to edit by hand.
 * - Line endings (CRLF or LF) are preserved.
 * - Strings are written with JSON.stringify, which is a valid double-quoted
 *   string in both YAML and TOML for the URLs and tokens written here.
 */

class UnreadableConfigError extends Error {}

const splitLines = (text) => {
    const eol = /\r\n/.test(text) ? '\r\n' : '\n';
    return { eol, lines: text === '' ? [] : text.split(/\r?\n/) };
};
const indentOf = (line) => line.length - line.trimStart().length;
const isBlank = (line) => line.trim() === '' || line.trimStart().startsWith('#');

// ── YAML: top-level `<rootKey>:` mapping, entry as a nested block ─────────

function yamlBlock(name, entry, indent) {
    const pad = ' '.repeat(indent);
    const out = [`${pad}${name}:`];
    const write = (obj, depth) => {
        for (const [key, value] of Object.entries(obj)) {
            const p = ' '.repeat(indent + 2 * depth);
            if (value && typeof value === 'object' && !Array.isArray(value)) {
                out.push(`${p}${key}:`);
                write(value, depth + 1);
            } else if (Array.isArray(value)) {
                out.push(`${p}${key}:`);
                value.forEach(item => out.push(`${p}  - ${JSON.stringify(item)}`));
            } else {
                out.push(`${p}${key}: ${JSON.stringify(value)}`);
            }
        }
    };
    write(entry, 1);
    return out;
}

/** Finds the root key line and the entry block inside it. */
function yamlLocate(lines, rootKey, name) {
    const rootIndex = lines.findIndex(l => new RegExp(`^${rootKey}:\\s*(#.*)?$`).test(l));
    if (rootIndex === -1) {
        if (lines.some(l => new RegExp(`^${rootKey}:`).test(l))) throw new UnreadableConfigError(`"${rootKey}" is written inline, so it can't be edited safely.`);
        return { rootIndex: -1 };
    }
    let end = rootIndex + 1;
    while (end < lines.length && (isBlank(lines[end]) || indentOf(lines[end]) > 0)) end++;
    const firstChild = lines.slice(rootIndex + 1, end).find(l => !isBlank(l));
    const childIndent = firstChild ? indentOf(firstChild) : 2;
    // `ai-model-db: {url: ...}` on one line: adding a block would duplicate the key.
    const inlineEntry = new RegExp(`^\\s*["']?${name}["']?:\\s*[^\\s#]`);
    if (lines.some((l, i) => i > rootIndex && i < end && indentOf(l) === childIndent && inlineEntry.test(l))) {
        throw new UnreadableConfigError('The entry is written inline, so it can\'t be edited safely.');
    }
    const entryIndex = lines.findIndex((l, i) => i > rootIndex && i < end && indentOf(l) === childIndent && new RegExp(`^\\s*["']?${name}["']?:\\s*(#.*)?$`).test(l));
    let entryEnd = entryIndex;
    if (entryIndex !== -1) {
        entryEnd = entryIndex + 1;
        while (entryEnd < end && (lines[entryEnd].trim() === '' || indentOf(lines[entryEnd]) > childIndent)) entryEnd++;
        // Trailing blank lines belong to whatever follows.
        while (entryEnd > entryIndex + 1 && lines[entryEnd - 1].trim() === '') entryEnd--;
    }
    return { rootIndex, childIndent, entryIndex, entryEnd };
}

const yaml = {
    read(text, rootKey, name) {
        const { lines } = splitLines(text || '');
        const at = yamlLocate(lines, rootKey, name);
        if (at.rootIndex === -1 || at.entryIndex === -1) return null;
        // The key line in plain form, so a comment or quotes on it do not make the entry look stale.
        const keyLine = `${' '.repeat(at.childIndent)}${name}:`;
        return [keyLine, ...lines.slice(at.entryIndex + 1, at.entryEnd).map(l => l.trimEnd())].join('\n');
    },
    expected(text, rootKey, name, entry) {
        const { lines } = splitLines(text || '');
        const at = yamlLocate(lines, rootKey, name);
        return yamlBlock(name, entry, at.childIndent || 2).join('\n');
    },
    apply(text, rootKey, name, entry) {
        const { eol, lines } = splitLines(text || '');
        const at = yamlLocate(lines, rootKey, name);
        if (at.rootIndex === -1) {
            const tail = lines.length && lines[lines.length - 1] === '' ? lines.slice(0, -1) : lines;
            return [...tail, `${rootKey}:`, ...yamlBlock(name, entry, 2), ''].join(eol);
        }
        const block = yamlBlock(name, entry, at.childIndent);
        if (at.entryIndex !== -1) lines.splice(at.entryIndex + 1, at.entryEnd - at.entryIndex - 1, ...block.slice(1));
        else lines.splice(at.rootIndex + 1, 0, ...block);
        return lines.join(eol);
    },
    remove(text, rootKey, name) {
        const { eol, lines } = splitLines(text || '');
        const at = yamlLocate(lines, rootKey, name);
        if (at.rootIndex === -1 || at.entryIndex === -1) return null;
        lines.splice(at.entryIndex, at.entryEnd - at.entryIndex);
        return lines.join(eol);
    },
};

// ── TOML: `[<rootKey>.<name>]` table plus its sub-tables ─────────────────

const tomlValue = (value) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        return `{ ${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)} = ${tomlValue(v)}`).join(', ')} }`;
    }
    if (Array.isArray(value)) return `[${value.map(tomlValue).join(', ')}]`;
    return JSON.stringify(value);
};

function tomlBlock(rootKey, name, entry) {
    return [`[${rootKey}.${name}]`, ...Object.entries(entry).map(([k, v]) => `${k} = ${tomlValue(v)}`)];
}

function tomlLocate(lines, rootKey, name) {
    const header = new RegExp(`^\\s*\\[\\s*${rootKey}\\.["']?${name}["']?(\\.[^\\]]+)?\\s*\\]\\s*(#.*)?$`);
    const inline = new RegExp(`^\\s*["']?${name}["']?\\s*=`);
    // `mcp_servers = {}` or `mcp_servers.x = ...` before any table header:
    // TOML forbids adding a [mcp_servers.<name>] table to it.
    const rootAssigned = new RegExp(`^\\s*["']?${rootKey}["']?\\s*[=.]`);
    let inRoot = false;
    let topLevel = true;
    for (const line of lines) {
        if (/^\s*\[/.test(line)) {
            topLevel = false;
            inRoot = new RegExp(`^\\s*\\[\\s*${rootKey}\\s*\\]`).test(line);
        } else if (inRoot && inline.test(line)) {
            throw new UnreadableConfigError('The entry is written as an inline table, so it can\'t be edited safely.');
        } else if (topLevel && rootAssigned.test(line)) {
            throw new UnreadableConfigError(`"${rootKey}" is written inline, so it can't be edited safely.`);
        }
    }
    const start = lines.findIndex(l => header.test(l));
    if (start === -1) return { start: -1 };
    let end = start + 1;
    while (end < lines.length && !(/^\s*\[/.test(lines[end]) && !header.test(lines[end]))) end++;
    // Blank lines and comments at the end belong to whatever follows.
    while (end > start + 1 && isBlank(lines[end - 1])) end--;
    return { start, end };
}

const toml = {
    read(text, rootKey, name) {
        const { lines } = splitLines(text || '');
        const at = tomlLocate(lines, rootKey, name);
        return at.start === -1 ? null : lines.slice(at.start, at.end).map(l => l.trimEnd()).join('\n');
    },
    expected(_text, rootKey, name, entry) {
        return tomlBlock(rootKey, name, entry).join('\n');
    },
    apply(text, rootKey, name, entry) {
        const { eol, lines } = splitLines(text || '');
        const at = tomlLocate(lines, rootKey, name);
        const block = tomlBlock(rootKey, name, entry);
        if (at.start !== -1) {
            lines.splice(at.start, at.end - at.start, ...block);
            return lines.join(eol);
        }
        const tail = lines.length && lines[lines.length - 1] === '' ? lines.slice(0, -1) : lines;
        return [...tail, ...(tail.length ? [''] : []), ...block, ''].join(eol);
    },
    remove(text, rootKey, name) {
        const { eol, lines } = splitLines(text || '');
        const at = tomlLocate(lines, rootKey, name);
        if (at.start === -1) return null;
        let { start } = at;
        if (start > 0 && lines[start - 1].trim() === '') start--; // take the blank line written before it
        lines.splice(start, at.end - start);
        return lines.join(eol);
    },
};

module.exports = { yaml, toml, UnreadableConfigError };
