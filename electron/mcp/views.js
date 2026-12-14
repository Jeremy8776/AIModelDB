/**
 * MCP Apps views (extension io.modelcontextprotocol/ui, spec 2026-01-26):
 * small HTML pages a supporting client shows in place of a tool's text result.
 *
 * Each view is a ui:// resource read with resources/read. A tool names its
 * view in _meta.ui.resourceUri, which ./protocol.js adds only for clients that
 * announced the extension at initialize. Clients without it get the normal
 * text content, so every view has a text fallback by construction.
 *
 * Invariants:
 * - Views are static files shipped in ./views. Data reaches them only through
 *   the host (tool-result notifications, tools/call), never by fetch: the
 *   default MCP Apps CSP blocks network access and we declare no domains.
 * - The shared script and stylesheet are inlined once at load, so each view
 *   is one self-contained HTML document.
 */

const fs = require('fs');
const path = require('path');

const UI_EXTENSION = 'io.modelcontextprotocol/ui';
const UI_MIME = 'text/html;profile=mcp-app';
const PLACEHOLDER = '<!-- AIMDB_SHARED -->';

const VIEWS = [
    { uri: 'ui://ai-model-db/model-card', name: 'model-card', title: 'Model card', description: 'A model\'s key facts, licence and links.', file: 'model-card.html', tools: ['get_model'] },
    { uri: 'ui://ai-model-db/compare', name: 'compare', title: 'Model comparison', description: 'Models side by side, with differences shaded.', file: 'compare.html', tools: ['compare_models'] },
    { uri: 'ui://ai-model-db/validation-review', name: 'validation-review', title: 'Validation review', description: 'Records to check, with buttons to confirm or flag each one.', file: 'validation-review.html', tools: ['get_validation_queue'] },
    // A write's result: before and after when it waits for review, with Approve
    // and Reject for clients trusted to approve in chat (review_change).
    { uri: 'ui://ai-model-db/review-change', name: 'review-change', title: 'Review a change', description: 'An agent edit or flag waiting for review, with before and after values.', file: 'review-change.html', tools: ['enrich_model', 'add_model', 'enrich_mcp_server', 'add_mcp_server', 'enrich_skill', 'submit_validation'] },
];

const cache = new Map();

function readView(file) {
    if (cache.has(file)) return cache.get(file);
    const dir = path.join(__dirname, 'views');
    const css = fs.readFileSync(path.join(dir, 'shared.css'), 'utf8');
    const js = fs.readFileSync(path.join(dir, 'shared.js'), 'utf8');
    const html = fs.readFileSync(path.join(dir, file), 'utf8')
        .replace(PLACEHOLDER, () => `<style>\n${css}</style>\n<script>\n${js}</script>`);
    cache.set(file, html);
    return html;
}

/** True when the client's initialize params announce MCP Apps with HTML views. */
function clientSupportsUi(initializeParams) {
    const ext = initializeParams && initializeParams.capabilities && initializeParams.capabilities.extensions;
    const ui = ext && typeof ext === 'object' ? ext[UI_EXTENSION] : null;
    return Boolean(ui && Array.isArray(ui.mimeTypes) && ui.mimeTypes.includes(UI_MIME));
}

function viewForTool(toolName) {
    return VIEWS.find(view => view.tools.includes(toolName)) || null;
}

/** resources/read contents for a ui:// URI, or null when the URI names no view. */
function readUiResource(uri) {
    const view = VIEWS.find(v => v.uri === uri);
    if (!view) return null;
    return [{
        uri: view.uri,
        mimeType: UI_MIME,
        text: readView(view.file),
        _meta: { ui: { prefersBorder: true } },
    }];
}

/** resources/list entries for the views (listed for clients with the extension). */
function uiResourceList() {
    return VIEWS.map(view => ({ uri: view.uri, name: view.name, title: view.title, description: view.description, mimeType: UI_MIME }));
}

module.exports = { VIEWS, UI_EXTENSION, UI_MIME, clientSupportsUi, viewForTool, readUiResource, uiResourceList };
