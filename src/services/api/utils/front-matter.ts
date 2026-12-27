/**
 * Reads the front matter of a Markdown file (the block between two `---` lines).
 *
 * shortcut: top-level `key: value` lines, `[a, b]` lists and `>` / `|` blocks only. Nested YAML
 * is skipped, not misread. Use a YAML parser when a source needs more.
 */
export function readFrontMatter(markdown: string): Record<string, string> {
    const block = markdown.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const fields: Record<string, string> = {};
    if (!block) return fields;
    const lines = block[1].split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const field = lines[i].match(/^([A-Za-z][\w-]*):\s*(.*)$/);
        if (!field) continue;
        let value = field[2].trim();
        if (/^[>|][+-]?$/.test(value)) {
            const text: string[] = [];
            while (i + 1 < lines.length && /^(\s+|$)/.test(lines[i + 1])) text.push(lines[++i].trim());
            value = text.join(' ').trim();
        }
        const quoted = value.match(/^(["'])([\s\S]*)\1$/);
        fields[field[1]] = quoted ? quoted[2].replace(/\\"/g, '"') : value;
    }
    return fields;
}

/** "[vision, scriptable]" -> ["vision", "scriptable"] */
export const frontMatterList = (value?: string): string[] =>
    (value || '').replace(/^\[|\]$/g, '').split(',').map(item => item.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
