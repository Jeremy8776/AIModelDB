/**
 * Resource URIs for records and the resource links added to tool results.
 *
 * Records are MCP resources at aimodeldb://model/<id>, aimodeldb://mcp-server/<id>
 * and aimodeldb://skill/<id>, with the id percent-encoded (ids can hold "/").
 * The renderer (src/services/mcp/agentResources.ts) builds the same URIs and
 * serves resources/list and resources/read; a test keeps the two in step.
 *
 * Invariants:
 * - A tool result links at most MAX_LINKS records, so a page of 200 rows does
 *   not double in size.
 * - Search rows get no links: each row already has the id, and 25 links cost more than the rows say.
 * - A queued write (review mode) gets no link: the record may not exist yet.
 */

const MAX_LINKS = 25;
const SEGMENT = { model: 'model', mcp_server: 'mcp-server', skill: 'skill' };

const SEARCH_TOOLS = new Set(['search_models', 'find_incomplete_models', 'search_mcp_servers', 'search_skills']);

const TOOL_KIND = {
    get_model: 'model', compare_models: 'model',
    enrich_model: 'model', add_model: 'model',
    get_mcp_server: 'mcp_server', get_install_config: 'mcp_server', enrich_mcp_server: 'mcp_server', add_mcp_server: 'mcp_server',
    get_skill: 'skill', enrich_skill: 'skill',
};

function resourceUri(kind, id) {
    return `aimodeldb://${SEGMENT[kind]}/${encodeURIComponent(id)}`;
}

const RESOURCE_TEMPLATES = [
    { uriTemplate: 'aimodeldb://model/{id}', name: 'model', title: 'AI model', description: 'Full record for one AI model, with missing fields and last validation.', mimeType: 'application/json' },
    { uriTemplate: 'aimodeldb://mcp-server/{id}', name: 'mcp-server', title: 'MCP server', description: 'Full record for one MCP server.', mimeType: 'application/json' },
    { uriTemplate: 'aimodeldb://skill/{id}', name: 'skill', title: 'Agent skill', description: 'Full record for one skill, plugin, rule or prompt.', mimeType: 'application/json' },
];

/**
 * resource_link content items for the records a tool result names.
 * @param {string} toolName
 * @param {object} value structured result
 */
function resourceLinks(toolName, value) {
    if (!value || typeof value !== 'object' || value.status === 'queued_for_review' || SEARCH_TOOLS.has(toolName)) return [];
    const records = Array.isArray(value.items) ? value.items
        : Array.isArray(value.models) ? value.models
            : typeof value.id === 'string' ? [value] : [];
    const links = [];
    for (const record of records) {
        if (links.length >= MAX_LINKS) break;
        if (!record || typeof record.id !== 'string') continue;
        const kind = SEGMENT[record.kind] ? record.kind : SEGMENT[value.kind] ? value.kind : TOOL_KIND[toolName];
        if (!kind) continue;
        links.push({
            type: 'resource_link',
            uri: resourceUri(kind, record.id),
            name: typeof record.name === 'string' ? record.name : record.id,
            mimeType: 'application/json',
        });
    }
    return links;
}

module.exports = { resourceUri, resourceLinks, RESOURCE_TEMPLATES, MAX_LINKS };
