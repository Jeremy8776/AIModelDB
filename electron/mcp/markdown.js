/**
 * Markdown text for tool results, used when the user picks "Markdown" in
 * Settings > Agent Access > Output. CLI agents read this text; structured
 * clients read structuredContent, which is unchanged.
 *
 * Invariants:
 * - Every value from the database is escaped for Markdown tables and capped
 *   in length, so a record cannot break the layout or flood the context.
 * - Unknown shapes fall back to a bullet list, never to an error.
 */

const CELL_MAX = 80;

function cell(value) {
    if (value === null || value === undefined || value === '') return '-';
    if (Array.isArray(value)) return cell(value.map(v => (v && typeof v === 'object' ? v.name ?? JSON.stringify(v) : v)).join(', '));
    if (typeof value === 'object') {
        if ('name' in value) return cell(value.type ? `${value.name} (${value.type}${value.commercial_use === false ? ', no commercial use' : ''})` : value.name);
        if ('at' in value && 'verdict' in value) return cell(`${value.verdict} ${String(value.at).slice(0, 10)}`);
        return cell(JSON.stringify(value));
    }
    // Backslashes first, so an existing "\|" cannot undo the pipe escape.
    const text = String(value).replace(/\s+/g, ' ').replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
    return text.length > CELL_MAX ? `${text.slice(0, CELL_MAX - 1)}…` : text;
}

function table(rows, columns) {
    if (rows.length === 0) return '_No results._';
    const head = `| ${columns.join(' | ')} |`;
    const rule = `| ${columns.map(() => '---').join(' | ')} |`;
    const body = rows.map(row => `| ${columns.map(c => cell(row[c])).join(' | ')} |`);
    return [head, rule, ...body].join('\n');
}

function columnsOf(rows) {
    const seen = new Set();
    rows.forEach(row => Object.keys(row).forEach(key => seen.add(key)));
    return [...seen];
}

function bullets(value) {
    return Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([key, v]) => `- **${key}**: ${cell(v)}`)
        .join('\n');
}

const noteLines = (value) => (value.notes || []).map(note => `\n\n${String(note).replace(/\s+/g, ' ')}`).join('');

function pagedList(title, value) {
    const shown = value.items.length;
    const range = shown > 0 ? `${value.offset + 1} to ${value.offset + shown}` : '0';
    const more = value.offset + shown < value.total ? ` Next page: offset ${value.offset + shown}.` : '';
    return `### ${title}\nShowing ${range} of ${value.total}.${more}\n\n${table(value.items, columnsOf(value.items))}${noteLines(value)}`;
}

function validationQueue(value) {
    if (value.items.length === 0) return `### Validation queue (${value.kind})\nNothing to check.`;
    const lines = value.items.map((item, i) => {
        const last = item.last_validated ? `last ${item.last_validated.verdict} ${item.last_validated.at.slice(0, 10)}` : 'never validated';
        const checks = item.checks.map(check => `   - ${cell(check)}`).join('\n');
        return `${value.offset + i + 1}. **${cell(item.name)}** \`${item.id}\` (${item.reasons.join(', ')}; ${last})\n${checks}`;
    });
    return `### Validation queue (${value.kind}): ${value.total} records\n\n${lines.join('\n')}\n\n${value.how_to_submit}`;
}

// Columns are labelled by name, with the id added when two models share a
// name, so neither model's values overwrite the other's.
function comparison(value) {
    const labels = value.models.map((m, i) => (value.models.some((o, j) => j !== i && o.name === m.name) ? `${m.name} (${m.id})` : m.name));
    const rows = value.fields.map(field => {
        const row = { field };
        value.models.forEach((m, i) => { row[labels[i]] = m[field]; });
        return row;
    });
    return `### Comparison\n\n${table(rows, ['field', ...labels])}`;
}

function record(value) {
    const { name, description, ...rest } = value;
    const lead = description ? `\n\n${String(description).slice(0, 600)}` : '';
    const shown = Object.fromEntries(Object.entries(rest).filter(([key, v]) =>
        !['editedFields', '_meta', 'images', 'analytics', 'source_stats'].includes(key) && v !== null && !(Array.isArray(v) && v.length === 0)));
    return `### ${cell(name)}${lead}\n\n${bullets(shown)}`;
}

/** Config text has to arrive whole, so it goes in a code block and is never shortened. */
function installConfig(value) {
    const fence = '~~~~';
    const block = (text) => `${fence}\n${String(text).split(fence).join('')}\n${fence}`;
    const options = value.options.map(option => [
        `**${cell(option.label)}**`,
        option.run_first ? `Run first:\n${block(option.run_first)}` : '',
        block(option.config),
        option.fill_in.length > 0 ? `Fill in: ${option.fill_in.map(name => `\`${name}\``).join(', ')}` : '',
        option.optional_settings.length > 0 ? `Optional: ${option.optional_settings.map(cell).join(', ')}` : '',
    ].filter(Boolean).join('\n\n'));
    const downloads = value.downloads.map(file => `Download: ${file.url}${file.sha256 ? ` (SHA-256 ${file.sha256})` : ''}`);
    return [`### ${cell(value.name)}`, ...options, ...downloads].join('\n\n') + noteLines(value);
}

const TITLES = {
    search_models: 'Models', find_incomplete_models: 'Models with gaps',
    search_mcp_servers: 'MCP servers', search_skills: 'Skills',
};

/**
 * @param {string} toolName
 * @param {object} value the tool's structured result
 * @returns {string}
 */
function toMarkdown(toolName, value) {
    if (TITLES[toolName] && Array.isArray(value.items)) return pagedList(TITLES[toolName], value);
    if (toolName === 'get_validation_queue' && Array.isArray(value.items)) return validationQueue(value);
    if (toolName === 'compare_models' && Array.isArray(value.models)) return comparison(value);
    if (toolName === 'get_install_config' && Array.isArray(value.options)) return installConfig(value);
    if (toolName.startsWith('get_') && typeof value.name === 'string') return record(value);
    if (toolName === 'db_stats') return `### Database overview\n\n${bullets(value)}`;
    return bullets(value);
}

module.exports = { toMarkdown, cell };
