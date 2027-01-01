#!/usr/bin/env node
/**
 * A small stdio MCP server that passes every message to the AI Model DB app on this computer.
 *
 * The app serves MCP over HTTP on a loopback address, and only while it runs. Some MCP clients
 * start servers as a program instead (stdio), and registries list packages and not local
 * addresses. This file is that program. It has no dependencies and holds no data.
 *
 * Invariants:
 *  - It connects to 127.0.0.1 only. The host is not a setting, so the token cannot leave the computer.
 *  - When the app is closed it still answers: one tool, `app_status`, says what to do. A client
 *    then shows a working server with clear advice, and not a broken one.
 *  - Only JSON-RPC goes to stdout. The token is never written anywhere.
 *  - When the app comes back, the next message starts a new session there and the client is told
 *    to read the tool list again. Nothing polls.
 */
const readline = require('readline');

const VERSION = '1.0.0';
const DEFAULT_PORT = 47821;
const PROTOCOL_VERSION = '2025-06-18';
const DOWNLOAD_URL = 'https://github.com/Jeremy8776/AIModelDB/releases/latest';
const CLOSED = 'AI Model DB is not running, or Agent Access is off. Open the app and switch on Settings > Agent Access. '
    + `If it is not installed, get it from ${DOWNLOAD_URL}. Then call app_status again.`;
const REFUSED = 'AI Model DB refused the token. Copy the token from Settings > Agent Access in the app into the settings of this server.';

const STATUS_TOOL = {
    name: 'app_status',
    title: 'Check the AI Model DB app',
    description: 'Says whether the AI Model DB app can be reached, and what to do if not. The database tools appear when it can.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
};

/** Some clients pass an empty setting on as its placeholder, "${user_config.token}". */
const setting = (value) => (typeof value === 'string' && !value.includes('${') ? value.trim() : '');

function readSettings(env) {
    const port = Number(setting(env.AI_MODEL_DB_PORT) || DEFAULT_PORT);
    const valid = Number.isInteger(port) && port >= 1024 && port <= 65535;
    return { token: setting(env.AI_MODEL_DB_TOKEN), port: valid ? port : DEFAULT_PORT };
}

/**
 * @param {{ token: string, port: number, send: (message: object) => void, fetch?: typeof globalThis.fetch }} options
 * @returns {{ handle: (message: any) => Promise<void> }}
 */
function createBridge({ token, port, send, fetch = globalThis.fetch }) {
    let initParams = null; // what the client said at its start, to repeat to an app that started later
    let session = null;
    let connected = false;

    /** One message to the app: { body } or { problem }. A notification has no body. */
    async function post(message) {
        let response;
        try {
            response = await fetch(`http://127.0.0.1:${port}/mcp`, {
                method: 'POST',
                redirect: 'error',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json, text/event-stream',
                    Authorization: `Bearer ${token}`,
                    ...(session ? { 'Mcp-Session-Id': session } : {}),
                },
                body: JSON.stringify(message),
            });
        } catch {
            connected = false;
            return { problem: CLOSED };
        }
        if (response.status === 401) {
            connected = false;
            return { problem: REFUSED };
        }
        if (response.status === 202) return {};
        let body;
        try {
            body = await response.json();
        } catch { /* handled below: not an answer of the app */ }
        if (!body || body.jsonrpc !== '2.0') {
            return { problem: `The program on port ${port} did not answer like AI Model DB (HTTP ${response.status}).` };
        }
        if (message.method === 'initialize') {
            session = response.headers.get('mcp-session-id');
            connected = true;
        }
        return { body };
    }

    /** Starts a session with an app that was closed before. Returns the problem, if any. */
    async function reconnect() {
        session = null;
        const { problem } = await post({ jsonrpc: '2.0', id: 'bridge-init', method: 'initialize', params: initParams || {} });
        if (problem) return problem;
        send({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' });
        return null;
    }

    const text = (words, isError) => ({ content: [{ type: 'text', text: words }], isError });

    /** The answer when the app cannot be reached. */
    function offlineAnswer({ id, method, params }, problem) {
        const result = (value) => ({ jsonrpc: '2.0', id, result: value });
        switch (method) {
            case 'initialize':
                return result({
                    protocolVersion: (params && params.protocolVersion) || PROTOCOL_VERSION,
                    capabilities: { tools: { listChanged: true }, resources: {}, prompts: {} },
                    serverInfo: { name: 'ai-model-db', title: 'AI Model DB (local app)', version: VERSION },
                    instructions: problem,
                });
            case 'tools/list': return result({ tools: [STATUS_TOOL] });
            case 'tools/call': return result(text(problem, params?.name !== STATUS_TOOL.name));
            case 'resources/list': return result({ resources: [] });
            case 'resources/templates/list': return result({ resourceTemplates: [] });
            case 'prompts/list': return result({ prompts: [] });
            default: return { jsonrpc: '2.0', id, error: { code: -32000, message: problem } };
        }
    }

    async function handle(message) {
        if (!message || typeof message !== 'object' || Array.isArray(message)) {
            send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Expected a single JSON-RPC 2.0 message' } });
            return;
        }
        const wantsAnswer = message.id !== undefined && typeof message.method === 'string';
        if (message.method === 'ping' && wantsAnswer) {
            send({ jsonrpc: '2.0', id: message.id, result: {} });
            return;
        }
        if (!wantsAnswer) {
            if (connected) await post(message);
            return;
        }

        let problem = null;
        if (message.method === 'initialize') initParams = message.params;
        else if (!connected) problem = await reconnect();

        const wantsStatus = message.method === 'tools/call' && message.params?.name === STATUS_TOOL.name;
        // `connected` is what the last message found. The app can have closed since, so ask it now.
        if (!problem && wantsStatus) problem = (await post({ jsonrpc: '2.0', id: 'bridge-ping', method: 'ping' })).problem;
        if (!problem && wantsStatus) {
            send({ jsonrpc: '2.0', id: message.id, result: text('AI Model DB is running and connected. Read the tool list again to see its tools.', false) });
            return;
        }
        if (!problem) {
            const answer = await post(message);
            if (answer.body) {
                // The list can change later, when the app closes and opens again.
                const tools = message.method === 'initialize' && answer.body.result?.capabilities?.tools;
                if (tools) tools.listChanged = true;
                send(answer.body);
                return;
            }
            problem = answer.problem || 'The app gave no answer.';
        }
        send(offlineAnswer(message, problem));
    }

    return { handle };
}

function main() {
    const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
    const bridge = createBridge({ ...readSettings(process.env), send });
    // One after the other, so nothing overtakes the start of the session.
    let queue = Promise.resolve();
    readline.createInterface({ input: process.stdin }).on('line', (line) => {
        if (!line.trim()) return;
        let message;
        try {
            message = JSON.parse(line);
        } catch {
            send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
            return;
        }
        // Except a ping: a client may close a server that is slow to answer it.
        if (message?.method === 'ping') void bridge.handle(message);
        else queue = queue.then(() => bridge.handle(message)).catch((error) => {
            process.stderr.write(`[ai-model-db] ${error && error.message}\n`);
        });
    });
}

if (require.main === module) main();

module.exports = { createBridge, readSettings, CLOSED, REFUSED, STATUS_TOOL, VERSION };
