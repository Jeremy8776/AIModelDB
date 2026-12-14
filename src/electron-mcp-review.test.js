/**
 * The "approve in chat" gate on the main-process side: review_change is
 * app-only (MCP Apps visibility), hidden from clients without views, and run
 * only for connections the user set to "Can approve in chat".
 */
import { describe, expect, it, vi } from 'vitest';
import { handleMessage, APPROVE_REFUSED_MESSAGE, READ_ONLY_MESSAGE } from '../electron/mcp/protocol.js';
import { TOOLS, APP_ONLY_TOOLS, APPROVE_TOOLS } from '../electron/mcp/tools.js';
import { cleanAccess } from '../electron/mcp/index.js';
import { viewForTool } from '../electron/mcp/views.js';

const ctx = (over = {}) => ({
    serverInfo: { name: 'ai-model-db', version: 'test' },
    tools: TOOLS,
    callTool: vi.fn(async () => ({ review_id: 'r1', id: 'm1', status: 'approved' })),
    ...over,
});
const call = (name, args) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
const list = () => ({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
const ARGS = { review_id: 'r1', decision: 'approve' };

describe('review_change trust gate', () => {
    it('declares visibility ["app"] so MCP Apps hosts hide it from the agent', async () => {
        const tool = TOOLS.find(t => t.name === 'review_change');
        expect(tool._meta).toEqual({ ui: { visibility: ['app'] } });
        expect(APP_ONLY_TOOLS.has('review_change')).toBe(true);
        expect(APPROVE_TOOLS.has('review_change')).toBe(true);
        const listed = (await handleMessage(list(), ctx({ supportsUi: true, canApprove: true }))).result.tools;
        expect(listed.find(t => t.name === 'review_change')._meta.ui.visibility).toEqual(['app']);
    });

    it('is not listed to clients that cannot show views', async () => {
        const listed = (await handleMessage(list(), ctx({ canApprove: true }))).result.tools;
        expect(listed.some(t => t.name === 'review_change')).toBe(false);
    });

    it('refuses an untrusted client and never reaches the app', async () => {
        const c = ctx({ supportsUi: true });
        const res = await handleMessage(call('review_change', ARGS), c);
        expect(res.result.isError).toBe(true);
        expect(res.result.content[0].text).toBe(APPROVE_REFUSED_MESSAGE);
        expect(c.callTool).not.toHaveBeenCalled();
    });

    it('refuses a read-only client before the trust check', async () => {
        const c = ctx({ supportsUi: true, canWrite: false, canApprove: true });
        const res = await handleMessage(call('review_change', ARGS), c);
        expect(res.result.content[0].text).toBe(READ_ONLY_MESSAGE);
        expect(c.callTool).not.toHaveBeenCalled();
    });

    it('passes a trusted client\'s decision to the app', async () => {
        const c = ctx({ supportsUi: true, canApprove: true });
        const res = await handleMessage(call('review_change', ARGS), c);
        expect(res.result.isError).toBe(false);
        expect(res.result.structuredContent).toEqual({ review_id: 'r1', id: 'm1', status: 'approved' });
        expect(c.callTool).toHaveBeenCalledWith('review_change', ARGS);
    });

    it('links every agent write to the review view, keeping a tool\'s own _meta', async () => {
        for (const name of ['enrich_model', 'add_model', 'enrich_mcp_server', 'add_mcp_server', 'enrich_skill', 'submit_validation']) {
            expect(viewForTool(name).uri, name).toBe('ui://ai-model-db/review-change');
        }
        const listed = (await handleMessage(list(), ctx({ supportsUi: true }))).result.tools;
        expect(listed.find(t => t.name === 'enrich_model')._meta).toEqual({ ui: { resourceUri: 'ui://ai-model-db/review-change' } });
    });

    it('keeps "approve-in-chat" as an access level and drops unknown ones', () => {
        expect(cleanAccess({ a: 'approve-in-chat', b: 'admin' })).toEqual({ a: 'approve-in-chat' });
    });
});
