/**
 * Runs the MCP Apps views in jsdom against a fake host, to check what the user
 * sees and what the view asks the host to do. The host side follows the MCP
 * Apps postMessage JSON-RPC (ui/initialize, tool-result, tools/call).
 */
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { readUiResource } from '../electron/mcp/views.js';

const item = (n) => ({ kind: 'model', id: `m${n}`, name: `Model ${n}`, url: `https://example.com/m${n}`, score: 1, reasons: ['gaps'], checks: ['missing: parameters'], last_validated: null });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

/** Loads a view with a fake parent window. toolCall(name, args) answers tools/call. */
async function mountView(uri, toolCall) {
    const html = readUiResource(uri)[0].text;
    const calls = [];
    let dom;
    const host = {
        postMessage(msg) {
            if (msg.method === 'tools/call') calls.push(msg.params);
            if (msg.id === undefined) return;
            const result = msg.method === 'tools/call' ? toolCall(msg.params.name, msg.params.arguments) : {};
            setTimeout(() => deliver({ jsonrpc: '2.0', id: msg.id, result }), 0);
        },
    };
    function deliver(data) {
        const event = new dom.window.Event('message');
        Object.defineProperty(event, 'data', { value: data });
        Object.defineProperty(event, 'source', { value: host });
        dom.window.dispatchEvent(event);
    }
    dom = new JSDOM(html, {
        runScripts: 'dangerously',
        beforeParse(window) { Object.defineProperty(window, 'parent', { value: host }); },
    });
    await tick();
    const doc = dom.window.document;
    const buttons = (label) => [...doc.querySelectorAll('button')].filter(b => b.textContent === label);
    const notifyResult = async (params) => { deliver({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params }); await tick(); };
    return {
        doc, calls, buttons,
        toolResult: (structuredContent) => notifyResult({ structuredContent }),
        toolError: (text) => notifyResult({ isError: true, content: [{ type: 'text', text }] }),
    };
}

describe('validation-review view', () => {
    it('keeps answered cards answered after Load more, so nothing is sent twice', async () => {
        const view = await mountView('ui://ai-model-db/validation-review', (name) => name === 'submit_validation'
            ? { structuredContent: { status: 'queued_for_review' } }
            : { structuredContent: { kind: 'model', total: 3, offset: 2, limit: 2, items: [item(3)] } });
        await view.toolResult({ kind: 'model', total: 3, offset: 0, limit: 2, items: [item(1), item(2)] });

        view.buttons('Confirm facts')[0].click();
        await tick(); await tick();
        expect(view.doc.body.textContent).toContain('Sent to the review list');

        view.buttons('Load more')[0].click();
        await tick(); await tick();

        const confirms = view.buttons('Confirm facts');
        expect(confirms).toHaveLength(3);
        expect(confirms[0].disabled).toBe(true);
        expect(view.doc.body.textContent).toContain('Sent to the review list');
        expect(view.doc.body.textContent).toContain('Showing 3 of 3');
        expect(view.buttons('Load more')).toHaveLength(0);
        expect(view.calls.map(c => c.name)).toEqual(['submit_validation', 'get_validation_queue']);
        expect(view.calls[1].arguments).toEqual({ kind: 'model', offset: 2, limit: 2 });
    });

    it('keeps the reason and stale_days filter when loading more', async () => {
        const view = await mountView('ui://ai-model-db/validation-review', () => ({ structuredContent: { kind: 'model', total: 3, items: [item(3)] } }));
        await view.toolResult({ kind: 'model', reason: 'flagged', stale_days: 30, total: 3, offset: 0, limit: 2, items: [item(1), item(2)] });
        view.buttons('Load more')[0].click();
        await tick(); await tick();
        expect(view.calls[0].arguments).toEqual({ kind: 'model', reason: 'flagged', stale_days: 30, offset: 2, limit: 2 });
    });

    it('shows a tool error instead of the loading text', async () => {
        const view = await mountView('ui://ai-model-db/validation-review', () => ({}));
        await view.toolError('No model with id "x".');
        expect(view.doc.getElementById('root').textContent).toBe('No model with id "x".');
    });

    it('refuses a flag with no notes without calling the host', async () => {
        const view = await mountView('ui://ai-model-db/validation-review', () => ({}));
        await view.toolResult({ kind: 'model', total: 1, offset: 0, limit: 20, items: [item(1)] });
        view.buttons('Flag')[0].click();
        await tick();
        expect(view.doc.body.textContent).toContain('Say what is wrong before flagging.');
        expect(view.calls).toHaveLength(0);
    });
});

const queued = (approve, over = {}) => ({
    id: 'deepseek-r1', status: 'queued_for_review', review_id: 'r1', would_change: ['parameters'],
    review: {
        type: 'edit', kind: 'model', record_name: 'DeepSeek-R1', client: 'Claude', evidence_url: 'https://example.com/r1',
        reason: null, is_new: false, changes: [{ field: 'parameters', before: '(none)', after: '671B' }], approve_in_chat: approve, ...over,
    },
});

describe('compare view', () => {
    it('prints only the rates a price has, never "null"', async () => {
        const view = await mountView('ui://ai-model-db/compare', () => ({}));
        const row = (id, pricing) => ({ id, name: id, pricing });
        await view.toolResult({ fields: ['pricing'], models: [row('a', [{ input: 3, output: null, flat: null, currency: 'USD', unit: '1M tokens' }]), row('b', [])] });
        const shown = view.doc.getElementById('root').textContent;
        expect(shown).toContain('3 in USD per 1M tokens');
        expect(shown).not.toContain('null');
    });
});

describe('review-change view', () => {
    const URI = 'ui://ai-model-db/review-change';

    it('shows before and after, and approves through review_change for a trusted client', async () => {
        const view = await mountView(URI, () => ({ structuredContent: { review_id: 'r1', id: 'deepseek-r1', status: 'approved' } }));
        await view.toolResult(queued(true));
        const text = view.doc.body.textContent;
        expect(text).toContain('DeepSeek-R1');
        expect(text).toContain('Edited by Claude');
        expect(text).toContain('671B');
        expect(view.doc.querySelector('td.diff').textContent).toBe('671B');
        expect(view.doc.querySelector('a').textContent).toBe('https://example.com/r1');

        view.buttons('Approve')[0].click();
        await tick(); await tick();
        expect(view.calls).toEqual([{ name: 'review_change', arguments: { review_id: 'r1', decision: 'approve' } }]);
        expect(view.doc.body.textContent).toContain('Approved.');
        expect(view.buttons('Approve')[0].disabled).toBe(true);
        expect(view.buttons('Reject')[0].disabled).toBe(true);
    });

    it('is read only for an untrusted client, pointing to the app', async () => {
        const view = await mountView(URI, () => ({}));
        await view.toolResult(queued(false));
        expect(view.doc.querySelectorAll('button')).toHaveLength(0);
        expect(view.doc.body.textContent).toContain('Approve in AI Model DB');
        expect(view.doc.body.textContent).toContain('671B');
    });

    it('offers Keep and Remove for a flag, and shows a refusal without disabling', async () => {
        const view = await mountView(URI, () => ({ isError: true, content: [{ type: 'text', text: 'Approving in chat is off for this connection.' }] }));
        await view.toolResult(queued(true, { type: 'flag', reason: 'Repository deleted', changes: [] }));
        expect(view.doc.body.textContent).toContain('Flagged by Claude');
        expect(view.doc.body.textContent).toContain('Repository deleted');
        view.buttons('Remove')[0].click();
        await tick(); await tick();
        expect(view.calls[0].arguments).toEqual({ review_id: 'r1', decision: 'remove' });
        expect(view.doc.body.textContent).toContain('Approving in chat is off');
        expect(view.buttons('Remove')[0].disabled).toBe(false);
    });

    it('shows a direct-mode write as saved, with no buttons', async () => {
        const view = await mountView(URI, () => ({}));
        await view.toolResult({ id: 'deepseek-r1', changed: ['parameters', 'license'], kept_user_edits: [] });
        expect(view.doc.body.textContent).toContain('Saved: parameters, license.');
        expect(view.doc.querySelectorAll('button')).toHaveLength(0);
    });
});
