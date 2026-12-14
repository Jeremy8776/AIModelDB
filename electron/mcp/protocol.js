/**
 * MCP JSON-RPC message handler, transport-free.
 *
 * Implements the server side of the Model Context Protocol lifecycle and the
 * tools feature: initialize, ping, tools/list, tools/call. Everything else gets
 * a "method not found" error. The HTTP transport in ./http-server.js feeds
 * parsed request bodies in here and writes back whatever this returns.
 *
 * Invariants:
 * - Notifications (no `id`) never produce a response, so the transport answers 202.
 * - A tool that throws becomes a tool result with isError: true, not a protocol
 *   error, so the calling agent sees the message and can correct its arguments.
 * - This module holds no state; session handling is not needed because the
 *   server only answers requests (no server-initiated messages).
 */

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

const ERR_PARSE = -32700;
const ERR_INVALID_REQUEST = -32600;
const ERR_METHOD_NOT_FOUND = -32601;
const ERR_INVALID_PARAMS = -32602;

const SERVER_INSTRUCTIONS = [
    'AI Model DB is a local registry of AI models, MCP servers and agent skills.',
    'Start with db_stats, then search_* to find records and get_* for full detail.',
    'find_incomplete_models lists models with missing fields; fill them with enrich_model.',
    'Only write facts you have checked against a primary source, and pass that source URL as evidence_url.',
    'Fields the user edited by hand are never overwritten.',
].join(' ');

function errorResponse(id, code, message) {
    return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

function resultResponse(id, result) {
    return { jsonrpc: '2.0', id, result };
}

function negotiateVersion(requested) {
    return SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : LATEST_PROTOCOL_VERSION;
}

/**
 * Handle one JSON-RPC message.
 * @param {unknown} message parsed JSON body (a single message, not a batch)
 * @param {{ serverInfo: {name: string, version: string}, tools: Array<object>, callTool: (name: string, args: object) => Promise<unknown> }} ctx
 * @returns {Promise<object|null>} the response, or null for a notification
 */
async function handleMessage(message, ctx) {
    if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0') {
        return errorResponse(null, ERR_INVALID_REQUEST, 'Expected a single JSON-RPC 2.0 message');
    }
    const { id, method, params } = message;
    const isNotification = id === undefined;
    if (typeof method !== 'string') {
        // A response from the client (we never send requests) or garbage: nothing to answer.
        return isNotification ? null : errorResponse(id, ERR_INVALID_REQUEST, 'Missing method');
    }
    if (isNotification) return null;

    switch (method) {
        case 'initialize':
            return resultResponse(id, {
                protocolVersion: negotiateVersion(params && params.protocolVersion),
                capabilities: { tools: { listChanged: false } },
                serverInfo: ctx.serverInfo,
                instructions: SERVER_INSTRUCTIONS,
            });
        case 'ping':
            return resultResponse(id, {});
        case 'tools/list':
            return resultResponse(id, { tools: ctx.tools });
        case 'tools/call': {
            const name = params && params.name;
            if (typeof name !== 'string' || !ctx.tools.some(t => t.name === name)) {
                return errorResponse(id, ERR_INVALID_PARAMS, `Unknown tool: ${String(name)}`);
            }
            const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
            try {
                const value = await ctx.callTool(name, args);
                return resultResponse(id, {
                    content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
                    structuredContent: value && typeof value === 'object' && !Array.isArray(value) ? value : { result: value },
                    isError: false,
                });
            } catch (error) {
                return resultResponse(id, {
                    content: [{ type: 'text', text: error && error.message ? error.message : String(error) }],
                    isError: true,
                });
            }
        }
        default:
            return errorResponse(id, ERR_METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
}

module.exports = {
    handleMessage,
    negotiateVersion,
    SUPPORTED_PROTOCOL_VERSIONS,
    LATEST_PROTOCOL_VERSION,
    ERR_PARSE,
    ERR_INVALID_REQUEST,
};
